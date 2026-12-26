// Nuotraukų įkėlimas: dekodavimas, miniatiūros, saugojimas IndexedDB.
import { decodeSource, kindOf, makeDerived, pdfPageCount } from "./decode";
import { PERF, setIcc, setOriginal, setPreviewBlob, setThumbBlob } from "./cache";
import { analyzeProfile } from "./icc";
import { addPhotos, newPhoto, setState, toast } from "../store";
import type { Photo, SrcKind } from "../types";

interface Job {
  file: File;
  kind: SrcKind;
  srcId: string;
  page?: number;
  pages?: number;
}

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));

export async function importFiles(input: File[]) {
  const accepted = input.filter((f) => kindOf(f.name, f.type));
  const skipped = input.length - accepted.length;
  if (!accepted.length) {
    toast("Nerasta palaikomų failų (JPG, PNG, TIFF, HEIC, PDF)", "error");
    return;
  }
  accepted.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  setState({ importing: { done: 0, total: accepted.length, label: "Ruošiama…" } });

  const jobs: Job[] = [];
  for (const file of accepted) {
    const kind = kindOf(file.name, file.type)!;
    const srcId = uid();
    if (kind === "pdf") {
      try {
        const n = await pdfPageCount(file);
        for (let i = 1; i <= n; i++) jobs.push({ file, kind, srcId, page: i, pages: n });
      } catch {
        toast(`PDF nepavyko atidaryti: ${file.name}`, "error");
      }
    } else jobs.push({ file, kind, srcId });
  }
  setState({ importing: { done: 0, total: jobs.length, label: "" } });

  let idx = 0;
  let done = 0;
  let failed = 0;
  const results: (Photo | null)[] = new Array(jobs.length).fill(null);
  const finished: boolean[] = new Array(jobs.length).fill(false);
  let flushed = 0;
  let lastFlush = 0;
  // photos pridedami originalia tvarka (tik užbaigtas pradžios segmentas)
  const flush = (force = false) => {
    if (!force && Date.now() - lastFlush < 250) return;
    const batch: Photo[] = [];
    let i = flushed;
    while (i < jobs.length && finished[i]) {
      const r = results[i];
      if (r) batch.push(r);
      i++;
    }
    flushed = i;
    lastFlush = Date.now();
    addPhotos(batch);
  };
  const origStored = new Set<string>();

  const worker = async () => {
    while (idx < jobs.length) {
      const i = idx++;
      const j = jobs[i];
      try {
        setState({ importing: { done, total: jobs.length, label: j.file.name } });
        const d = await decodeSource(j.file, j.kind, j.page ?? 1);
        const { thumb, preview } = await makeDerived(d.bitmap);
        const id = uid();
        const w = d.bitmap.width;
        const h = d.bitmap.height;
        d.bitmap.close();
        setThumbBlob(id, thumb);
        setPreviewBlob(id, preview);
        if (!origStored.has(j.srcId)) {
          origStored.add(j.srcId);
          setOriginal(j.srcId, j.file);
        }
        let icc: Photo["icc"] = null;
        if (d.icc && d.icc.length > 128) {
          setIcc(id, d.icc);
          icc = analyzeProfile(d.icc);
        }
        const base = j.file.name.replace(/\.[^.]+$/, "");
        results[i] = newPhoto({
          id,
          srcId: j.srcId,
          name: j.pages && j.pages > 1 ? `${base}_p${j.page}` : base,
          kind: j.kind,
          pdfPage: j.page,
          bytes: j.file.size,
          origW: w,
          origH: h,
          icc,
          jpgBpp: j.kind === "jpg" ? (j.file.size * 8) / (w * h) : undefined,
        });
      } catch (e) {
        failed++;
        console.error(e);
        toast(`Nepavyko įkelti: ${j.file.name}`, "error");
      }
      finished[i] = true;
      done++;
      flush();
    }
  };

  await Promise.all(Array.from({ length: Math.min(PERF.importConcurrency, jobs.length) }, () => worker()));
  flush(true);
  setState({ importing: null });
  const ok = jobs.length - failed;
  toast(`Įkelta: ${ok}${failed ? `, nepavyko: ${failed}` : ""}${skipped ? `, praleista nepalaikomų: ${skipped}` : ""}`, failed ? "error" : "ok");
}

/** Rekursyvus aplankų skaitymas (drag & drop). */
export async function filesFromDrop(dt: DataTransfer): Promise<File[]> {
  const out: File[] = [];
  const entries: any[] = [];
  for (const it of Array.from(dt.items ?? [])) {
    const e = (it as any).webkitGetAsEntry?.();
    if (e) entries.push(e);
    else if (it.kind === "file") {
      const f = it.getAsFile();
      if (f) out.push(f);
    }
  }
  const walk = async (e: any) => {
    if (e.isFile) {
      await new Promise<void>((res) => e.file((f: File) => (out.push(f), res()), () => res()));
    } else if (e.isDirectory) {
      const reader = e.createReader();
      for (;;) {
        const batch: any[] = await new Promise((res) => reader.readEntries(res, () => res([])));
        if (!batch.length) break;
        for (const b of batch) await walk(b);
      }
    }
  };
  for (const e of entries) await walk(e);
  if (!out.length && dt.files?.length) out.push(...Array.from(dt.files));
  return out;
}
