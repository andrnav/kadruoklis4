import { useEffect } from "react";
import { ChevronLeft, ChevronRight, CheckCircle2, Info, Loader2, X, XCircle, AlertTriangle } from "lucide-react";
import { getState, setActive, setState, useStore } from "../store";
import { cancelExport } from "../lib/exporter";
import { RightPanel } from "./RightPanel";
import { Stage } from "./Stage";

export function Toasts() {
  const toasts = useStore((s) => s.toasts);
  return (
    <div className="pointer-events-none fixed bottom-4 left-4 z-[80] flex flex-col gap-2">
      {toasts.map((t) => (
        <div key={t.id} className="bd bg-panel flex items-center gap-2 rounded-lg px-3 py-2 text-[13px] font-semibold shadow-xl">
          {t.kind === "error" ? <XCircle size={16} className="text-red-500" /> : t.kind === "ok" ? <CheckCircle2 size={16} className="text-green-500" /> : <Info size={16} className="text-[var(--accent)]" />}
          {t.msg}
        </div>
      ))}
    </div>
  );
}

export function ImportProgress() {
  const imp = useStore((s) => s.importing);
  if (!imp) return null;
  const pct = imp.total ? Math.round((imp.done / imp.total) * 100) : 0;
  return (
    <div className="bd bg-panel fixed left-1/2 top-24 z-[70] w-[360px] -translate-x-1/2 rounded-xl p-3 shadow-2xl">
      <div className="mb-1.5 flex items-center gap-2 font-bold">
        <Loader2 size={16} className="spin text-[var(--accent)]" /> Įkeliama… {imp.done} / {imp.total}
      </div>
      <div className="h-2 overflow-hidden rounded bg-panel3">
        <div className="h-full bg-[var(--accent)] transition-all" style={{ width: `${pct}%` }} />
      </div>
      <div className="t-muted mt-1 truncate text-xs">{imp.label}</div>
    </div>
  );
}

export function ExportToast() {
  const job = useStore((s) => s.exportJob);
  useEffect(() => {
    if (job && job.status !== "running" && !job.errors.length && !job.warns.length) {
      const t = setTimeout(() => setState((s) => (s.exportJob?.id === job.id ? { exportJob: null } : {})), 6000);
      return () => clearTimeout(t);
    }
  }, [job?.status, job?.id]);
  if (!job) return null;
  const pct = job.total ? Math.round((job.done / job.total) * 100) : 0;
  const running = job.status === "running";
  return (
    <div className="bd bg-panel fixed bottom-4 right-4 z-[70] w-[340px] rounded-xl p-3 shadow-2xl">
      <div className="mb-1 flex items-center gap-2 font-bold">
        {running ? <Loader2 size={16} className="spin text-[var(--accent)]" /> : job.status === "done" ? <CheckCircle2 size={16} className="text-green-500" /> : <XCircle size={16} className="text-red-500" />}
        <span className="flex-1 truncate">
          {running ? "Eksportuojama" : job.status === "done" ? "Eksportas baigtas" : job.status === "cancelled" ? "Eksportas atšauktas" : "Eksportas nepavyko"}
        </span>
        {running ? (
          <button className="btn btn-sm" onClick={cancelExport}>
            Atšaukti
          </button>
        ) : (
          <button className="btn btn-sm btn-icon" onClick={() => setState({ exportJob: null })}>
            <X size={13} />
          </button>
        )}
      </div>
      <div className="t-muted truncate text-xs">{job.label}</div>
      <div className="mt-1.5 h-2 overflow-hidden rounded bg-panel3">
        <div className="h-full bg-[var(--accent)] transition-all" style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-1 flex justify-between text-xs">
        <span className="truncate">{running ? job.current : ""}</span>
        <b>
          {job.done} / {job.total}
        </b>
      </div>
      {(job.errors.length > 0 || job.warns.length > 0) && (
        <div className="mt-2 max-h-28 space-y-1 overflow-y-auto text-[11px]">
          {job.errors.map((e, i) => (
            <div key={"e" + i} className="flex gap-1 text-red-500">
              <XCircle size={12} className="mt-0.5 shrink-0" /> {e}
            </div>
          ))}
          {job.warns.map((e, i) => (
            <div key={"w" + i} className="flex gap-1 text-amber-500">
              <AlertTriangle size={12} className="mt-0.5 shrink-0" /> {e}
            </div>
          ))}
        </div>
      )}
      {running && <div className="t-muted mt-1.5 text-[11px]">Galite toliau dirbti – eksportas naudoja pradžioje užfiksuotus nustatymus.</div>}
    </div>
  );
}

export function ViewerModal() {
  const viewer = useStore((s) => s.viewer);
  const photo = useStore((s) => (s.viewer ? (s.photos.find((p) => p.id === s.viewer!.id) ?? null) : null));
  const count = useStore((s) => s.photos.length);
  if (!viewer || !photo) return null;
  const go = (d: number) => {
    const { photos } = getState();
    const i = photos.findIndex((p) => p.id === viewer.id);
    const n = photos[(i + d + photos.length) % photos.length];
    if (n) {
      setActive(n.id);
      setState({ viewer: { id: n.id, mode: "edit" } });
    }
  };
  return (
    <div className="bg-app fixed inset-0 z-50 flex flex-col">
      <div className="bd-b bg-panel flex items-center gap-2 px-3 py-2">
        <button className="btn btn-sm btn-icon" onClick={() => go(-1)} disabled={count < 2} title="Ankstesnė (←)">
          <ChevronLeft size={15} />
        </button>
        <button className="btn btn-sm btn-icon" onClick={() => go(1)} disabled={count < 2} title="Kita (→)">
          <ChevronRight size={15} />
        </button>
        <div className="flex-1 truncate font-extrabold">{photo.name}</div>
        <button className="btn" onClick={() => setState({ viewer: null })} title="Uždaryti (Esc)">
          <X size={15} /> Uždaryti
        </button>
      </div>
      <div className="flex min-h-0 flex-1">
        <Stage key={viewer.id + viewer.mode} photo={photo} initial={viewer.mode} />
        <RightPanel />
      </div>
    </div>
  );
}
