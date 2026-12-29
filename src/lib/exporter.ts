import { manifests, otherFolder, printFolder, selectedChannel, type Line } from "./printOrder";
import { listChannels } from "./noritsu";
// Eksporto orkestratorius: nuosekliai po vieną nuotrauką siunčia į Web Worker, renka ZIP.
import ExportWorker from "../workers/export.worker?worker&inline";
import { getIcc, getOriginal } from "./cache";
import { decodeSource } from "./decode";
import { computeGeo, effectiveCm, folderNameFor } from "./geometry";
import { createHandler, type ItemMsg, type OutMsg, type InMsg } from "./pipeline";
import { getState, setState, toast, type ExportJob } from "../store";
import type { ExportSnapshot, Photo, Settings } from "../types";

let queue: Promise<void> = Promise.resolve();
let cancelCurrent: (() => void) | null = null;
let jobSeq = 1;

export function cancelExport() {
  cancelCurrent?.();
}

function sanitize(n: string) {
  return n.replace(/[\\/:*?"<>|]+/g, "_").trim() || "foto";
}

function baseName(p: Photo, index: number, s: Settings) {
  if (s.rename.enabled) {
    const n = String(Math.max(0, Math.floor(s.rename.start)) + index).padStart(Math.max(1, s.rename.digits), "0");
    return sanitize(`${s.rename.prefix}${n}`);
  }
  return sanitize(p.name);
}

export function buildSnapshots(all: Photo[], subset: Photo[], s: Settings, lines?: Line[]): ExportSnapshot[] {
  const used = new Map<string, Set<string>>();
  const channels = lines ? listChannels(s.machine) : [];
  return subset.map((p, i) => {
    const row = lines?.[i];
    const nonNoritsuMode = p.mode === "free" || p.mode === "edge";
    const channel = row && !row.large && !row.real && !nonNoritsuMode && row.format !== "jpg"
      ? selectedChannel(row, channels)
      : undefined;

    const index = all.indexOf(p);
    const photo: Photo = { ...p, copies: row ? Number(row.qty) : p.copies, adj: { ...p.adj } };
    const cm = effectiveCm(photo);
    const geo = computeGeo(photo);
    const real = !!row?.real;
    const folder = channel
      ? printFolder(channel)
      : row?.large
        ? ""
        : real && cm
          ? sanitize(`RS ${Math.round(geo.dpi ?? geo.exportDpi ?? 0)}dpi ${cm[0].toFixed(1).replace(".", ",")} X ${cm[1].toFixed(1).replace(".", ",")}`)
          : p.mode === "free"
            ? "Laisvas"
            : p.mode === "edge" && cm
              ? sanitize(`Kraštinė ${Math.min(...cm).toFixed(1).replace(/\.0$/, "")}cm`)
              : row
                ? row.format === "jpg" ? "JPG" : ""
                : s.zipMode === "byFormat"
                  ? sanitize(folderNameFor(photo))
                  : "";
    let base = baseName(p, index, s);
    if (channel) {
      base =
        base
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/[^a-zA-Z0-9._ -]/g, "_")
          .slice(0, 120)
          .trim() || "foto";
    }
    const set = used.get(folder) ?? new Set<string>();
    used.set(folder, set);
    const formatPrefix = (row?.large || p.mode === "edge") && cm
      ? `${Math.min(...cm).toFixed(1).replace(/\.0$/, "")}x${Math.max(...cm).toFixed(1).replace(/\.0$/, "")} - `
      : "";
    let name = row?.large
      ? `${formatPrefix}${photo.copies > 1 ? `${photo.copies}x - ` : ""}${base}`
      : `${formatPrefix}${photo.copies}x ${base}`;
    let k = 2;
    while (set.has(name.toLowerCase())) name = `${photo.copies}x ${base}_${k++}`;
    set.add(name.toLowerCase());
    return {
      photo,
      print: channel ? { channel: channel.channel } : undefined,
      fileName: `${name}.jpg`,
      folder,
      embedSrgb: s.embedSrgb,
      quality: s.jpgQuality,
    };
  });
}

export function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  const url = URL.createObjectURL(blob);
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

interface Engine {
  post(m: InMsg, transfer?: Transferable[]): void;
  stop(): void;
}

function createEngine(onMsg: (m: OutMsg) => void): Engine {
  if (typeof Worker !== "undefined" && typeof OffscreenCanvas !== "undefined") {
    try {
      const w: Worker = new ExportWorker();
      w.onmessage = (e) => onMsg(e.data);
      return { post: (m, t) => w.postMessage(m, t ?? []), stop: () => w.terminate() };
    } catch {
      /* fallback */
    }
  }
  // Atsarginis variantas – pagrindinė gija
  let chain: Promise<void> = Promise.resolve();
  const h = createHandler((m) => setTimeout(() => onMsg(m), 0));
  return {
    post: (m) => {
      if (m.type === "cancel") return void h(m);
      chain = chain.then(() => new Promise<void>((r) => setTimeout(r, 0))).then(() => h(m));
    },
    stop: () => void h({ type: "cancel" }),
  };
}

async function prepareItem(snap: ExportSnapshot, index: number): Promise<{ msg: ItemMsg; transfer: Transferable[] }> {
  const p = snap.photo;
  const blob = await getOriginal(p.srcId);
  if (!blob) throw new Error("Originalus failas nerastas");
  const icc = await getIcc(p.id);
  const path = snap.folder ? `${snap.folder}/${snap.fileName}` : snap.fileName;
  const msg: ItemMsg = { type: "item", index, path, snap, icc: icc ? icc.slice() : null };
  const transfer: Transferable[] = [];
  if (p.kind === "jpg" || p.kind === "png") msg.blob = blob;
  else {
    const d = await decodeSource(blob, p.kind, p.pdfPage ?? 1, true);
    msg.bitmap = d.bitmap;
    transfer.push(d.bitmap);
  }
  return { msg, transfer };
}

function runJob(label: string, snaps: ExportSnapshot[], kind: "zip" | "single"): Promise<void> {
  const run = async () => {
    const job: ExportJob = {
      id: jobSeq++,
      label,
      total: snaps.length,
      done: 0,
      current: "",
      status: "running",
      errors: [],
      warns: [],
    };
    setState({ exportJob: job });
    const upd = (patch: Partial<ExportJob>) =>
      setState((s) => (s.exportJob?.id === job.id ? { exportJob: { ...s.exportJob, ...patch } } : {}));
    let cancelled = false;
    const waiters = new Map<number, (m: Extract<OutMsg, { type: "item-done" }>) => void>();
    let zipResolve: ((m: Extract<OutMsg, { type: "zip" }>) => void) | null = null;
    const engine = createEngine((m) => {
      if (m.type === "item-done") waiters.get(m.index)?.(m);
      else if (m.type === "zip") zipResolve?.(m);
    });
    cancelCurrent = () => {
      cancelled = true;
      engine.post({ type: "cancel" });
      engine.stop();
      waiters.forEach((w) => w({ type: "item-done", index: -1, ok: false, error: "cancelled" }));
    };
    try {
      engine.post({ type: "start", kind });
      let okCount = 0;
      const done: ExportSnapshot[] = [];
      let single: Blob | null = null;
      for (let i = 0; i < snaps.length; i++) {
        if (cancelled) break;
        const snap = snaps[i];
        upd({ current: snap.fileName });
        try {
          const { msg, transfer } = await prepareItem(snap, i);
          if (cancelled) {
            msg.bitmap?.close();
            break;
          }
          const res = new Promise<Extract<OutMsg, { type: "item-done" }>>((r) => waiters.set(i, r));
          engine.post(msg, transfer);
          const r = await res;
          waiters.delete(i);
          if (cancelled) break;
          if (r.ok) {
            okCount++;
            done.push(snap);
            if (r.warn) job.warns.push(`${snap.fileName}: ${r.warn}`);
            if (r.blob) single = r.blob;
          } else job.errors.push(`${snap.fileName}: ${r.error}`);
        } catch (e: any) {
          job.errors.push(`${snap.fileName}: ${e?.message ?? e}`);
        }
        upd({ done: i + 1, errors: [...job.errors], warns: [...job.warns] });
        await new Promise((r) => setTimeout(r, 0)); // leidžiame UI atsigauti
      }
      if (cancelled) {
        upd({ status: "cancelled" });
        return;
      }
      if (kind === "zip") {
        if (!okCount) {
          upd({ status: "error" });
          return;
        }
        const zp = new Promise<Extract<OutMsg, { type: "zip" }>>((r) => (zipResolve = r));
        engine.post({ type: "finish", files: manifests(done) });
        const z = await zp;
        const d = new Date();
        const pad = (n: number) => String(n).padStart(2, "0");
        download(
          z.blob,
          `Kadruoklis_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}.zip`,
        );
      } else if (single) {
        download(single, snaps[0].fileName);
      }
      upd({ status: job.errors.length && !okCount ? "error" : "done", current: "" });
    } catch (e: any) {
      job.errors.push(String(e?.message ?? e));
      upd({ status: "error", errors: [...job.errors] });
    } finally {
      engine.stop();
      cancelCurrent = null;
    }
  };
  const p = queue.then(run, run);
  queue = p.catch(() => undefined);
  return p;
}

export function exportZip(subset: Photo[], label: string) {
  const { photos, settings } = getState();
  if (!subset.length) {
    toast("Nėra ką eksportuoti", "info");
    return;
  }
  if (settings.autprint) {
    setState({ review: { photos: subset, label } });
    return;
  }
  const snaps = buildSnapshots(photos, subset, settings);
  void runJob(label, snaps, "zip");
}

export function exportSingle(p: Photo) {
  const { photos, settings } = getState();
  const snaps = buildSnapshots(photos, [p], settings);
  void runJob(snaps[0].fileName, snaps, "single");
}

export function exportReviewed(label: string, lines: Line[], machine: Settings["machine"]) {
  const { photos, settings } = getState();
  const snaps = buildSnapshots(
    photos,
    lines.map((l) => l.photo),
    { ...settings, machine },
    lines,
  );
  setState({ review: null });
  void runJob(label, snaps, "zip");
}
