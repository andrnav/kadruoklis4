// Atminties valdymas: ribotos talpyklos dekoduotiems vaizdams, originalų saugykla.
import { dbDel, dbGet, dbPut } from "./db";
import type { Src } from "./render";
import type { Photo } from "../types";

const mem = (navigator as any).deviceMemory ?? 4;
const cores = navigator.hardwareConcurrency ?? 4;

export const PERF = {
  lowEnd: mem <= 2 || cores <= 2,
  importConcurrency: mem >= 8 && cores >= 8 ? 3 : cores >= 4 && mem >= 4 ? 2 : 1,
  thumbLimit: mem <= 2 ? 50 : mem <= 4 ? 100 : 200,
  previewLimit: mem <= 2 ? 2 : 4,
  previewSize: mem <= 2 ? 1200 : 1600,
  thumbSize: 400,
};

class LRU<V extends { close?: () => void }> {
  private m = new Map<string, V>();
  constructor(private limit: number) {}
  get(k: string) {
    const v = this.m.get(k);
    if (v) {
      this.m.delete(k);
      this.m.set(k, v);
    }
    return v;
  }
  set(k: string, v: V) {
    this.delete(k);
    this.m.set(k, v);
    while (this.m.size > this.limit) {
      const first = this.m.keys().next().value as string;
      this.delete(first);
    }
  }
  delete(k: string) {
    const v = this.m.get(k);
    if (v) {
      try {
        v.close?.();
      } catch {
        /* ignore */
      }
      this.m.delete(k);
    }
  }
  clear() {
    for (const k of [...this.m.keys()]) this.delete(k);
  }
}

const thumbBmps = new LRU<ImageBitmap>(PERF.thumbLimit);
const previewBmps = new LRU<ImageBitmap>(PERF.previewLimit);
const thumbBlobs = new Map<string, Blob>();
const originals = new Map<string, Blob>(); // seanso metu failų nuorodos (ne dekoduoti)
const iccBytes = new Map<string, Uint8Array>();
const pending = new Map<string, Promise<ImageBitmap | null>>();

export function setThumbBlob(id: string, b: Blob) {
  thumbBlobs.set(id, b);
  dbPut("thumbs", id, b);
}
export function setPreviewBlob(id: string, b: Blob) {
  dbPut("previews", id, b);
  previewBmps.delete(id);
}
export function setOriginal(srcId: string, b: Blob) {
  originals.set(srcId, b);
  dbPut("originals", srcId, b);
}
export function setIcc(id: string, bytes: Uint8Array) {
  iccBytes.set(id, bytes);
  dbPut("icc", id, bytes);
}
export async function getIcc(id: string): Promise<Uint8Array | null> {
  const m = iccBytes.get(id);
  if (m) return m;
  const d = await dbGet<Uint8Array>("icc", id);
  if (d) iccBytes.set(id, d);
  return d ?? null;
}
export async function getOriginal(srcId: string): Promise<Blob | null> {
  const m = originals.get(srcId);
  if (m) return m;
  const d = await dbGet<Blob>("originals", srcId);
  if (d) originals.set(srcId, d);
  return d ?? null;
}

async function loadBitmap(key: string, cache: LRU<ImageBitmap>, store: "thumbs" | "previews"): Promise<ImageBitmap | null> {
  const hit = cache.get(key);
  if (hit) return hit;
  const pk = store + key;
  const p = pending.get(pk);
  if (p) return p;
  const job = (async () => {
    let blob = store === "thumbs" ? thumbBlobs.get(key) : undefined;
    if (!blob) blob = await dbGet<Blob>(store, key);
    if (!blob) return null;
    if (store === "thumbs") thumbBlobs.set(key, blob);
    try {
      const bmp = await createImageBitmap(blob);
      cache.set(key, bmp);
      return bmp;
    } catch {
      return null;
    }
  })().finally(() => pending.delete(pk));
  pending.set(pk, job);
  return job;
}

export const getThumbBitmap = (id: string) => loadBitmap(id, thumbBmps, "thumbs");
export const getPreviewBitmap = (id: string) => loadBitmap(id, previewBmps, "previews");

export function peekThumb(id: string) {
  return thumbBmps.get(id);
}

export function thumbSrc(p: Photo, bmp: ImageBitmap): Src {
  return { img: bmp, w: p.origW, h: p.origH };
}

export async function removePhotoData(photo: Photo, stillUsedSrc: boolean) {
  thumbBmps.delete(photo.id);
  previewBmps.delete(photo.id);
  thumbBlobs.delete(photo.id);
  iccBytes.delete(photo.id);
  dbDel("thumbs", photo.id);
  dbDel("previews", photo.id);
  dbDel("icc", photo.id);
  if (!stillUsedSrc) {
    originals.delete(photo.srcId);
    dbDel("originals", photo.srcId);
  }
}

export function clearMemory() {
  thumbBmps.clear();
  previewBmps.clear();
  thumbBlobs.clear();
  originals.clear();
  iccBytes.clear();
  pending.clear();
}
