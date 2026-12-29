import { useRef, useSyncExternalStore } from "react";
import { DEFAULT_ADJ, DEFAULT_SETTINGS, type CropMode, type Photo, type Settings } from "./types";
import { dbGet, dbPut } from "./lib/db";
import { computeGeo, effectiveCm, rotDims } from "./lib/geometry";
import { clearMemory, removePhotoData } from "./lib/cache";
import { dbClearAll } from "./lib/db";

export interface ExportJob {
  id: number;
  label: string;
  total: number;
  done: number;
  current: string;
  status: "running" | "done" | "cancelled" | "error";
  errors: string[];
  warns: string[];
}
export interface Toast {
  id: number;
  msg: string;
  kind: "info" | "error" | "ok";
}

export interface State {
  photos: Photo[];
  activeId: string | null;
  selected: Set<string>;
  settings: Settings;
  viewer: { id: string; mode: "edit" | "100" } | null;
  settingsOpen: boolean;
  review: {photos: Photo[]; label: string} | null;
  importing: { done: number; total: number; label: string } | null;
  exportJob: ExportJob | null;
  toasts: Toast[];
  hydrated: boolean;
}

function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem("kadruoklis.settings");
    if (raw) {
      const s = JSON.parse(raw);
      return {
        ...DEFAULT_SETTINGS,
        ...s,
        calibrationMeasuredCm:
          s.calibrationMeasuredCm == null || s.calibrationMeasuredCm === ""
            ? null
            : Math.max(1, Math.min(100, Number(s.calibrationMeasuredCm) || 30)),
        rename: { ...DEFAULT_SETTINGS.rename, ...(s.rename ?? {}) },
        formats: Array.isArray(s.formats) && s.formats.length
          ? s.formats.map((f: Settings["formats"][number]) => ({
              ...f,
              visible: f.visible ?? DEFAULT_SETTINGS.formats.find((d) => d.id === f.id)?.visible ?? true,
            }))
          : DEFAULT_SETTINGS.formats,
        quality: Array.isArray(s.quality) && s.quality.length === 3 ? s.quality : DEFAULT_SETTINGS.quality,
      };
    }
  } catch {
    /* ignore */
  }
  return DEFAULT_SETTINGS;
}

let state: State = {
  photos: [],
  activeId: null,
  selected: new Set(),
  settings: loadSettings(),
  viewer: null,
  settingsOpen: false,
  review: null,
  importing: null,
  exportJob: null,
  toasts: [],
  hydrated: false,
};

const listeners = new Set<() => void>();
export const getState = () => state;
export function setState(patch: Partial<State> | ((s: State) => Partial<State>)) {
  const p = typeof patch === "function" ? patch(state) : patch;
  state = { ...state, ...p };
  listeners.forEach((l) => l());
}
export function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}
export function useStore<T>(sel: (s: State) => T): T {
  // useSyncExternalStore requires getSnapshot to return the same reference
  // while the underlying store state has not changed. Cache each hook's
  // selected value by the immutable state object to avoid render loops when
  // selectors create arrays or objects.
  const cache = useRef<{ state: State | null; value: T | undefined }>({
    state: null,
    value: undefined,
  });

  const getSnapshot = () => {
    if (cache.current.state !== state) {
      cache.current = { state, value: sel(state) };
    }
    return cache.current.value as T;
  };

  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

// ---------- Nustatymai ----------
export function setSettings(patch: Partial<Settings>) {
  const settings = { ...state.settings, ...patch };
  setState({ settings });
  try {
    localStorage.setItem("kadruoklis.settings", JSON.stringify(settings));
  } catch {
    /* ignore */
  }
}

// ---------- Pranešimai ----------
let toastId = 1;
export function toast(msg: string, kind: Toast["kind"] = "info", ms = 4000) {
  const id = toastId++;
  setState((s) => ({ toasts: [...s.toasts, { id, msg, kind }] }));
  setTimeout(() => setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), ms);
}

// ---------- Nuotraukos ----------
export function newPhoto(base: Partial<Photo> & Pick<Photo, "id" | "srcId" | "name" | "kind" | "bytes" | "origW" | "origH">): Photo {
  return {
    icc: null,
    mode: "free",
    formatId: null,
    fmtName: "",
    fmtW: null,
    fmtH: null,
    orient: "auto",
    rot90: 0,
    angle: 0,
    cx: 0.5,
    cy: 0.5,
    zoom: 1,
    freeW: 1,
    freeH: 1,
    rsDpi: state.settings.rsDpi,
    cutline: true,
    copies: 1,
    filter: "none",
    adj: { ...DEFAULT_ADJ },
    ...base,
  };
}

export function addPhotos(list: Photo[]) {
  if (!list.length) return;
  setState((s) => ({ photos: [...s.photos, ...list], activeId: s.activeId ?? list[0].id }));
}

export function updatePhoto(id: string, patch: Partial<Photo> | ((p: Photo) => Partial<Photo>)) {
  setState((s) => {
    const i = s.photos.findIndex((p) => p.id === id);
    if (i < 0) return {};
    const p = s.photos[i];
    const np = { ...p, ...(typeof patch === "function" ? patch(p) : patch) };
    const photos = s.photos.slice();
    photos[i] = np;
    return { photos };
  });
}

export function setActive(id: string | null) {
  if (state.activeId !== id) setState({ activeId: id });
}

export function toggleSelect(id: string) {
  const sel = new Set(state.selected);
  if (sel.has(id)) sel.delete(id);
  else sel.add(id);
  setState({ selected: sel });
}
export function selectRange(toId: string) {
  const ids = state.photos.map((p) => p.id);
  const a = ids.indexOf(state.activeId ?? toId);
  const b = ids.indexOf(toId);
  if (a < 0 || b < 0) return;
  const sel = new Set(state.selected);
  for (let i = Math.min(a, b); i <= Math.max(a, b); i++) sel.add(ids[i]);
  setState({ selected: sel });
}
export const selectAll = () => setState((s) => ({ selected: new Set(s.photos.map((p) => p.id)) }));
export const clearSelection = () => setState({ selected: new Set() });

export function removePhoto(id: string) {
  const s = state;
  const p = s.photos.find((x) => x.id === id);
  if (!p) return;
  const photos = s.photos.filter((x) => x.id !== id);
  const idx = s.photos.findIndex((x) => x.id === id);
  const sel = new Set(s.selected);
  sel.delete(id);
  const activeId = s.activeId === id ? (photos[Math.min(idx, photos.length - 1)]?.id ?? null) : s.activeId;
  setState({ photos, selected: sel, activeId, viewer: s.viewer?.id === id ? null : s.viewer });
  removePhotoData(p, photos.some((x) => x.srcId === p.srcId));
}

export function removeSelected() {
  [...state.selected].forEach(removePhoto);
}

export function setCopies(id: string, n: number) {
  updatePhoto(id, { copies: Math.max(1, Math.min(999, Math.round(n) || 1)) });
}

export function rotatedCenter(p: Photo, steps: number): Partial<Photo> {
  let { cx, cy, freeW, freeH } = p;
  for (let i = 0; i < ((steps % 4) + 4) % 4; i++) {
    const ncx = 1 - cy;
    const ncy = cx;
    cx = ncx;
    cy = ncy;
    [freeW, freeH] = [freeH, freeW];
  }
  return { cx, cy, freeW, freeH, rot90: ((((p.rot90 + steps) % 4) + 4) % 4) as Photo["rot90"] };
}

export function rotate90(id: string) {
  updatePhoto(id, (p) => rotatedCenter(p, 1));
}

export function toggleOrient(id: string) {
  updatePhoto(id, (p) => {
    const cm = effectiveCm(p);
    if (!cm) return {};
    return { orient: cm[0] >= cm[1] ? "v" : "h" };
  });
}

// ---------- Viršutinės juostos veiksmai (aktyviai nuotraukai) ----------
const DEFAULT_FMT_NAME = "10x15";


/** Nustato fizinį dydį pagal vieną kraštinę, išsaugant visą originalo proporciją. */
export function setEdgeCmActive(cmValue: number) {
  const id = state.activeId;
  const p = state.photos.find((x) => x.id === id);
  if (!id || !p || !(cmValue > 0)) return;
  const [w, h] = rotDims(p);
  const ratio = w / h;
  const longCm = w >= h ? cmValue : cmValue / ratio;
  const shortCm = w >= h ? cmValue / ratio : cmValue;
  updatePhoto(id, {
    mode: "edge",
    formatId: null,
    fmtName: "",
    fmtW: Math.min(longCm, shortCm),
    fmtH: Math.max(longCm, shortCm),
    orient: "auto",
    zoom: 1,
  });
}

/** Pagal pageidaujamą DPI apskaičiuoja viso originalo fizinį dydį. */
export function setEdgeDpiActive(dpiValue: number) {
  const id = state.activeId;
  const p = state.photos.find((x) => x.id === id);
  if (!id || !p || !(dpiValue > 0)) return;
  const [w, h] = rotDims(p);
  const longCm = (Math.max(w, h) / dpiValue) * 2.54;
  const shortCm = (Math.min(w, h) / dpiValue) * 2.54;
  updatePhoto(id, {
    mode: "edge",
    formatId: null,
    fmtName: "",
    fmtW: shortCm,
    fmtH: longCm,
    orient: "auto",
    zoom: 1,
  });
}

export function setModeActive(mode: CropMode) {
  const id = state.activeId;
  if (!id) return;
  updatePhoto(id, (p) => {
    if (mode === "free") return { mode };
    if (mode === "edge") {
      const [w, h] = rotDims(p);
      const longCm = 44;
      const shortCm = longCm * Math.min(w, h) / Math.max(w, h);
      return { mode, formatId: null, fmtName: "", fmtW: shortCm, fmtH: longCm, orient: "auto", zoom: 1 };
    }
    if (p.fmtW == null || p.fmtH == null) {
      const f = state.settings.formats.find((x) => x.name === DEFAULT_FMT_NAME) ?? state.settings.formats[0];
      if (f) return { mode, formatId: f.id, fmtName: f.name, fmtW: Math.min(f.w, f.h), fmtH: Math.max(f.w, f.h) };
    }
    return { mode };
  });
}

export function setFormatActive(formatId: string) {
  const id = state.activeId;
  const f = state.settings.formats.find((x) => x.id === formatId);
  if (!id || !f) return;
  updatePhoto(id, (p) => ({
    mode: p.mode === "free" ? "crop" : p.mode,
    formatId: f.id,
    fmtName: f.name,
    fmtW: Math.min(f.w, f.h),
    fmtH: Math.max(f.w, f.h),
    orient: "auto",
  }));
}

/** Rankinis matmenų įvedimas (vienkartinis, nestandartinis). w,h – efektyvūs kadro matmenys. */
export function setCustomActive(w: number, h: number) {
  const id = state.activeId;
  if (!id || !(w > 0) || !(h > 0)) return;
  updatePhoto(id, (p) => ({
    mode: p.mode === "free" ? "crop" : p.mode,
    formatId: null,
    fmtName: "",
    fmtW: Math.min(w, h),
    fmtH: Math.max(w, h),
    orient: w === h ? p.orient : w > h ? "h" : "v",
  }));
}

export function applyFromActive(scope: "selected" | "all") {
  const src = state.photos.find((p) => p.id === state.activeId);
  if (!src) return;
  const targets = state.photos.filter((p) => p.id !== src.id && (scope === "all" || state.selected.has(p.id)));
  if (!targets.length) {
    toast(scope === "selected" ? "Nėra pažymėtų nuotraukų" : "Nėra kitų nuotraukų", "info");
    return;
  }
  const ids = new Set(targets.map((t) => t.id));
  setState((s) => ({
    photos: s.photos.map((p) => {
      if (!ids.has(p.id)) return p;
      const steps = src.rot90 - p.rot90;
      const rot = steps ? rotatedCenter(p, steps) : {};
      return {
        ...p,
        ...rot,
        mode: src.mode,
        formatId: src.formatId,
        fmtName: src.fmtName,
        fmtW: src.fmtW,
        fmtH: src.fmtH,
        orient: src.orient,
        rsDpi: src.rsDpi,
        cutline: src.cutline,
      };
    }),
  }));
  toast(`Pritaikyta ${targets.length} nuotr.`, "ok", 2500);
}


/** Pašalina visus įkeltų nuotraukų duomenis, bet palieka naudotojo nustatymus. */
export async function clearAllPhotos() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }

  lastSaved = [];
  setState({
    photos: [],
    activeId: null,
    selected: new Set(),
    viewer: null,
    importing: null,
    exportJob: null,
  });

  // Atlaisviname RAM talpyklas ir išvalome IndexedDB: originalus, miniatiūras,
  // peržiūras, ICC profilius bei išsaugotą projektą.
  clearMemory();
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  await dbClearAll();
  lastSaved = [];
  toast("Nuotraukos ištrintos ✅", "ok");
}

// ---------- Apskaita ----------
export const totalCopies = (photos: Photo[]) => photos.reduce((s, p) => s + p.copies, 0);

// ---------- Projekto saugojimas ----------
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let lastSaved: Photo[] | null = null;
subscribe(() => {
  if (!state.hydrated || state.photos === lastSaved) return;
  lastSaved = state.photos;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    dbPut("meta", "project", { photos: state.photos, activeId: state.activeId });
  }, 700);
});

export async function hydrate() {
  const proj = await dbGet<{ photos: Photo[]; activeId: string | null }>("meta", "project");
  if (proj?.photos?.length && !state.photos.length) {
    lastSaved = proj.photos;
    setState({ photos: proj.photos, activeId: proj.activeId ?? proj.photos[0].id, hydrated: true });
  } else {
    setState({ hydrated: true });
  }
}

export function geoOf(p: Photo) {
  return computeGeo(p);
}
