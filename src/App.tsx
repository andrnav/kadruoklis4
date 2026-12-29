import { PrintReview } from "./components/PrintReview";
import { useEffect, useState } from "react";
import { UploadCloud } from "lucide-react";
import { LightroomView } from "./components/LightroomView";
import { ExportToast, ImportProgress, Toasts, ViewerModal } from "./components/Overlays";
import { PrintboxView } from "./components/PrintboxView";
import { RightPanel } from "./components/RightPanel";
import { SettingsModal } from "./components/SettingsModal";
import { TopBar } from "./components/TopBar";
import { filesFromDrop, importFiles } from "./lib/importer";
import { getState, hydrate, setActive, setState, useStore } from "./store";

function navigate(d: number) {
  const { photos, activeId, viewer } = getState();
  if (!photos.length) return;
  const i = Math.max(0, photos.findIndex((p) => p.id === activeId));
  const n = photos[Math.max(0, Math.min(photos.length - 1, i + d))];
  setActive(n.id);
  if (viewer) setState({ viewer: { id: n.id, mode: "edit" } });
}

export default function App() {
  const view = useStore((s) => s.settings.view);
  const theme = useStore((s) => s.settings.theme);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    hydrate();
  }, []);

  useEffect(() => {
    let depth = 0;
    const hasFiles = (e: DragEvent) => {
      const dt = e.dataTransfer;
      if (!dt) return false;
      const types = Array.from(dt.types ?? []).map((type) => String(type).toLowerCase());
      // Safari ir Chromium ne visada pateikia vienodą DataTransfer.types būseną.
      return types.includes("files") || dt.files.length > 0 ||
        Array.from(dt.items ?? []).some((item) => item.kind === "file");
    };
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth++;
      setDragging(true);
    };
    const over = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    };
    const leave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (!depth) setDragging(false);
    };
    const drop = async (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.stopPropagation();
      depth = 0;
      setDragging(false);
      const dt = e.dataTransfer;
      if (!dt) return;
      try {
        const files = await filesFromDrop(dt);
        if (files.length) importFiles(files);
        else setState({ importing: null });
      } catch (error) {
        console.error("Failų drag & drop klaida:", error);
        // Atsarginis kelias naršyklėms, kuriose nepavyksta perskaityti DataTransferItem.
        const fallback = Array.from(dt.files ?? []);
        if (fallback.length) importFiles(fallback);
      }
    };
    const key = (e: KeyboardEvent) => {
      if (getState().review) return;
      const t = e.target as HTMLElement;
      if (t && ["INPUT", "SELECT", "TEXTAREA"].includes(t.tagName) && (t as HTMLInputElement).type !== "range") return;
      if (e.key === "Escape") {
        const s = getState();
        if (s.viewer) setState({ viewer: null });
        else if (s.settingsOpen) setState({ settingsOpen: false });
      } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
        if (e.key === "ArrowUp" && getState().settings.view !== "lightroom") return;
        if ((t as HTMLInputElement)?.type === "range") return;
        e.preventDefault();
        navigate(-1);
      } else if (e.key === "ArrowRight" || e.key === "ArrowDown") {
        if (e.key === "ArrowDown" && getState().settings.view !== "lightroom") return;
        if ((t as HTMLInputElement)?.type === "range") return;
        e.preventDefault();
        navigate(1);
      }
    };
    // Capture fazė užtikrina, kad vidiniai komponentai neužblokuotų failų nuleidimo.
    window.addEventListener("dragenter", enter, true);
    window.addEventListener("dragover", over, true);
    window.addEventListener("dragleave", leave, true);
    window.addEventListener("drop", drop, true);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("dragenter", enter, true);
      window.removeEventListener("dragover", over, true);
      window.removeEventListener("dragleave", leave, true);
      window.removeEventListener("drop", drop, true);
      window.removeEventListener("keydown", key);
    };
  }, []);

  return (
    <div className="flex h-full flex-col">
      <TopBar />
      <div className="flex min-h-0 flex-1">
        {view === "printbox" ? <PrintboxView /> : <LightroomView />}
        <RightPanel />
      </div>
      <ViewerModal />
      <SettingsModal />
      <PrintReview />
      <ImportProgress />
      <ExportToast />
      <Toasts />
      {dragging && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center" style={{ background: "rgba(37,99,235,.35)", pointerEvents: "none" }}>
          <div className="bg-panel flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-[var(--accent)] px-16 py-12 shadow-2xl">
            <UploadCloud size={56} className="text-[var(--accent)]" />
            <div className="text-xl font-black">Paleiskite failus ar aplankus</div>
          </div>
        </div>
      )}
    </div>
  );
}
