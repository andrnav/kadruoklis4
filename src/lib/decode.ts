// Failų dekodavimas pagrindinėje gijoje (TIFF, HEIC, PDF, JPG, PNG) ir miniatiūrų kūrimas.
import { iccFromHeic, iccFromJpeg, iccFromPng } from "./icc";
import { PERF } from "./cache";
import type { Photo, SrcKind } from "../types";

export function kindOf(name: string, type = ""): SrcKind | null {
  const e = name.toLowerCase().split(".").pop() ?? "";
  if (["jpg", "jpeg", "jpe", "jfif"].includes(e) || type === "image/jpeg") return "jpg";
  if (e === "png" || type === "image/png") return "png";
  if (["tif", "tiff"].includes(e) || type === "image/tiff") return "tiff";
  if (["heic", "heif"].includes(e) || type === "image/heic" || type === "image/heif") return "heic";
  if (e === "pdf" || type === "application/pdf") return "pdf";
  return null;
}

export interface Decoded {
  bitmap: ImageBitmap;
  icc: Uint8Array | null;
}

let pdfLib: any = null;
let lastPdf: { blob: Blob; doc: any } | null = null;

async function loadPdf(blob: Blob) {
  if (lastPdf && lastPdf.blob === blob) return lastPdf.doc;
  if (!pdfLib) {
    pdfLib = await import("pdfjs-dist");
    const raw = (await import("pdfjs-dist/build/pdf.worker.min.mjs?raw")).default as string;
    const url = URL.createObjectURL(new Blob([raw], { type: "text/javascript" }));
    pdfLib.GlobalWorkerOptions.workerPort = new Worker(url, { type: "module" });
  }
  if (lastPdf) {
    try {
      lastPdf.doc.destroy();
    } catch {
      /* ignore */
    }
    lastPdf = null;
  }
  const data = new Uint8Array(await blob.arrayBuffer());
  const doc = await pdfLib.getDocument({ data }).promise;
  lastPdf = { blob, doc };
  return doc;
}

export async function pdfPageCount(blob: Blob): Promise<number> {
  const doc = await loadPdf(blob);
  return doc.numPages;
}

/** Dekoduoja originalą pilna raiška. Skirta: miniatiūroms, 100 % peržiūrai ir eksportui (ne JPG/PNG). */
export async function decodeSource(blob: Blob, kind: SrcKind, page = 1, raw = false): Promise<Decoded> {
  const opts = (raw ? { colorSpaceConversion: "none" } : {}) as ImageBitmapOptions;
  if (kind === "jpg" || kind === "png") {
    const head = new Uint8Array(await blob.slice(0, 1 << 20).arrayBuffer());
    const icc = kind === "jpg" ? iccFromJpeg(head) : iccFromPng(head);
    return { bitmap: await createImageBitmap(blob, opts), icc };
  }
  if (kind === "tiff") {
    const UTIFmod: any = await import("utif");
    const UTIF = UTIFmod.default ?? UTIFmod;
    const buf = await blob.arrayBuffer();
    const ifds = UTIF.decode(buf);
    if (!ifds.length) throw new Error("Tuščias TIFF");
    UTIF.decodeImage(buf, ifds[0]);
    const rgba = UTIF.toRGBA8(ifds[0]);
    const w = ifds[0].width as number;
    const h = ifds[0].height as number;
    const iccTag = ifds[0].t34675 as number[] | undefined;
    const icc = iccTag && iccTag.length ? new Uint8Array(iccTag) : null;
    const img = new ImageData(new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.byteLength), w, h);
    return { bitmap: await createImageBitmap(img), icc };
  }
  if (kind === "heic") {
    const heic2any: any = (await import("heic2any")).default;
    const out = await heic2any({ blob, toType: "image/jpeg", quality: 1 });
    const jpg: Blob = Array.isArray(out) ? out[0] : out;
    const head = new Uint8Array(await blob.slice(0, 1 << 20).arrayBuffer());
    return { bitmap: await createImageBitmap(jpg, opts), icc: iccFromHeic(head) };
  }
  // PDF
  const doc = await loadPdf(blob);
  const pg = await doc.getPage(page);
  const base = pg.getViewport({ scale: 1 });
  const scale = Math.min(300 / 72, 9000 / Math.max(base.width, base.height));
  const vp = pg.getViewport({ scale });
  const c = document.createElement("canvas");
  c.width = Math.round(vp.width);
  c.height = Math.round(vp.height);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  await pg.render({ canvasContext: ctx, viewport: vp, canvas: c }).promise;
  const bitmap = await createImageBitmap(c);
  c.width = 0;
  return { bitmap, icc: null };
}

function toBlob(c: HTMLCanvasElement, q: number): Promise<Blob> {
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("toBlob"))), "image/jpeg", q));
}

async function scaled(bmp: ImageBitmap, max: number, q: number): Promise<Blob> {
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(bmp.width * k));
  c.height = Math.max(1, Math.round(bmp.height * k));
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  const b = await toBlob(c, q);
  c.width = 0;
  return b;
}

export async function makeDerived(bmp: ImageBitmap) {
  const thumb = await scaled(bmp, PERF.thumbSize, 0.8);
  const preview = await scaled(bmp, PERF.previewSize, 0.88);
  return { thumb, preview };
}

/** Pilnos raiškos originalas 100 % peržiūrai (dekoduojamas tik prireikus). */
export async function decodeOriginalFor(photo: Photo, blob: Blob): Promise<ImageBitmap> {
  const d = await decodeSource(blob, photo.kind, photo.pdfPage ?? 1);
  return d.bitmap;
}
