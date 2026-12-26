import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { getOriginal, getPreviewBitmap, getThumbBitmap, peekThumb } from "./lib/cache";
import { decodeSource } from "./lib/decode";
import type { Src } from "./lib/render";
import type { Photo } from "./types";

/** Elemento dydis (CSS px). */
export function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const upd = () => setSize((s) => (s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight }));
    upd();
    const ro = new ResizeObserver(upd);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

/** Miniatiūros arba PREVIEW šaltinis (ImageBitmap iš ribotos talpyklos). */
export function useSrc(photo: Photo | null | undefined, kind: "thumb" | "preview"): [Src | null, () => void] {
  const id = photo?.id;
  const [bmp, setBmp] = useState<ImageBitmap | null>(() => (id && kind === "thumb" ? (peekThumb(id) ?? null) : null));
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    if (!id) {
      setBmp(null);
      return;
    }
    const cached = kind === "thumb" ? peekThumb(id) : null;
    if (cached) setBmp(cached);
    else if (kind === "preview") setBmp(null);
    (kind === "thumb" ? getThumbBitmap(id) : getPreviewBitmap(id)).then((b) => alive && b && setBmp(b));
    return () => {
      alive = false;
    };
  }, [id, kind, tick]);
  const refresh = useCallback(() => setTick((t) => t + 1), []);
  const src: Src | null = bmp && photo ? { img: bmp, w: photo.origW, h: photo.origH } : null;
  return [src, refresh];
}

/** Pilnos raiškos originalas – dekoduojamas tik kai enabled, atlaisvinamas išjungus. */
export function useOriginal(photo: Photo | null | undefined, enabled: boolean) {
  const [state, setState] = useState<{ status: "idle" | "loading" | "ready" | "error"; src: Src | null; error?: string }>({ status: "idle", src: null });
  const id = photo?.id;
  useEffect(() => {
    if (!enabled || !photo) {
      setState({ status: "idle", src: null });
      return;
    }
    let alive = true;
    let bmp: ImageBitmap | null = null;
    setState({ status: "loading", src: null });
    (async () => {
      try {
        const blob = await getOriginal(photo.srcId);
        if (!blob) throw new Error("Originalus failas nerastas");
        const d = await decodeSource(blob, photo.kind, photo.pdfPage ?? 1);
        if (!alive) {
          d.bitmap.close();
          return;
        }
        bmp = d.bitmap;
        setState({ status: "ready", src: { img: bmp, w: photo.origW, h: photo.origH } });
      } catch (e: any) {
        if (alive) setState({ status: "error", src: null, error: String(e?.message ?? e) });
      }
    })();
    return () => {
      alive = false;
      setState({ status: "idle", src: null });
      setTimeout(() => bmp?.close(), 50);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, enabled]);
  return state;
}
