// Eksporto konvejeris. Veikia Web Worker'yje (arba pagrindinėje gijoje, jei Worker/OffscreenCanvas nepalaikomas).
import { Zip, ZipPassThrough } from "fflate";
import type { ExportSnapshot } from "../types";
import { computeGeo } from "./geometry";
import { createConverter, getSrgbProfile } from "./icc";
import { finalizeJpeg } from "./jpeg";
import { applyOpsToCanvas, makeCanvas, renderOutput, type PixelOps, type Src } from "./render";

export interface StartMsg {
  type: "start";
  kind: "zip" | "single";
}
export interface ItemMsg {
  type: "item";
  index: number;
  path: string;
  snap: ExportSnapshot;
  blob?: Blob;
  bitmap?: ImageBitmap;
  icc?: Uint8Array | null;
}
export interface FinishMsg {
  type: "finish";
  files: {path:string; text:string}[];
}
export interface CancelMsg {
  type: "cancel";
}
export type InMsg = StartMsg | ItemMsg | FinishMsg | CancelMsg;

export type OutMsg =
  | { type: "item-done"; index: number; ok: boolean; error?: string; warn?: string; blob?: Blob }
  | { type: "zip"; blob: Blob; count: number };

const MAX_SIDE = 16384;
const MAX_PIXELS = 190_000_000;

async function toJpegBytes(canvas: any, quality: number): Promise<Uint8Array> {
  let blob: Blob;
  if (typeof canvas.convertToBlob === "function") blob = await canvas.convertToBlob({ type: "image/jpeg", quality });
  else blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b: Blob | null) => (b ? res(b) : rej(new Error("JPG kodavimas nepavyko"))), "image/jpeg", quality));
  return new Uint8Array(await blob.arrayBuffer());
}

export async function renderToJpeg(m: ItemMsg): Promise<{ bytes: Uint8Array; warn?: string }> {
  const { photo, embedSrgb, quality } = m.snap;
  const geo = computeGeo(photo);
  if (geo.outW > MAX_SIDE || geo.outH > MAX_SIDE || geo.outW * geo.outH > MAX_PIXELS) {
    m.bitmap?.close();
    throw new Error(`Per didelė raiška (${geo.outW}×${geo.outH} px) – naršyklė jos nesugeneruos`);
  }
  let bitmap = m.bitmap;
  if (!bitmap) {
    if (!m.blob) throw new Error("Nėra originalaus failo");
    bitmap = await createImageBitmap(m.blob, { colorSpaceConversion: "none" } as ImageBitmapOptions);
  }
  const src: Src = { img: bitmap, w: photo.origW, h: photo.origH };
  const canvas = makeCanvas(geo.outW, geo.outH);
  const ctx = (canvas as any).getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
  renderOutput(ctx, geo.outW, geo.outH, src, photo, geo, { zoom: 1, x0: 0, y0: 0 });
  bitmap.close();

  // ICC logika: konvertavimas ir profilio įrašymas yra skirtingi dalykai
  let iccOut: Uint8Array | null = null;
  let convert: PixelOps["convert"] = null;
  let warn: string | undefined;
  const raw = m.icc && m.icc.length ? m.icc : null;
  if (raw && photo.icc) {
    if (embedSrgb && !photo.icc.isSrgb) {
      const conv = createConverter(raw);
      if (conv) {
        convert = conv;
        iccOut = getSrgbProfile();
      } else {
        iccOut = raw;
        warn = `Profilis „${photo.icc.name}“ neatpažintas – spalvos nekonvertuotos, originalus profilis išsaugotas`;
      }
    } else {
      iccOut = raw;
    }
  }
  applyOpsToCanvas(ctx, geo.outW, geo.outH, { filter: photo.filter, adj: photo.adj, convert });
  const bytes = await toJpegBytes(canvas, quality);
  (canvas as any).width = 0;
  return { bytes: finalizeJpeg(bytes, geo.exportDpi, iccOut), warn };
}

export function createHandler(post: (m: OutMsg, transfer?: Transferable[]) => void) {
  let zip: Zip | null = null;
  let parts: Blob[] = [];
  let kind: "zip" | "single" = "zip";
  let count = 0;
  let cancelled = false;

  const handle = async (m: InMsg) => {
    if (m.type === "start") {
      kind = m.kind;
      cancelled = false;
      parts = [];
      count = 0;
      if (kind === "zip") {
        zip = new Zip((err, chunk, final) => {
          if (cancelled) return;
          if (err) return;
          parts.push(new Blob([chunk as BlobPart]));
          if (final) {
            post({ type: "zip", blob: new Blob(parts, { type: "application/zip" }), count });
            parts = [];
          }
        });
      }
    } else if (m.type === "item") {
      if (cancelled) return;
      try {
        const { bytes, warn } = await renderToJpeg(m);
        if (cancelled) return;
        if (kind === "zip" && zip) {
          const f = new ZipPassThrough(m.path);
          zip.add(f);
          f.push(bytes, true);
          count++;
          post({ type: "item-done", index: m.index, ok: true, warn });
        } else {
          post({ type: "item-done", index: m.index, ok: true, warn, blob: new Blob([bytes as BlobPart], { type: "image/jpeg" }) });
        }
      } catch (e: any) {
        post({ type: "item-done", index: m.index, ok: false, error: String(e?.message ?? e) });
      }
    } else if (m.type === "finish") {
      if (zip && !cancelled) {
        for(const file of m.files){
          const entry = new ZipPassThrough(file.path);
          zip.add(entry);
          entry.push(new TextEncoder().encode(file.text),true);
        }
        zip.end();
      }
      zip = null;
    } else if (m.type === "cancel") {
      cancelled = true;
      zip = null;
      parts = [];
    }
  };
  return handle;
}
