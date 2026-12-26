// ICC profilių skaitymas, konvertavimas į sRGB ir sRGB profilio generavimas.
import { unzlibSync } from "fflate";

const dv = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const tag4 = (b: Uint8Array, o: number) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);

interface TagEntry {
  off: number;
  size: number;
}

function readTags(bytes: Uint8Array): Record<string, TagEntry> | null {
  if (bytes.length < 132) return null;
  const v = dv(bytes);
  if (tag4(bytes, 36) !== "acsp") return null;
  const n = v.getUint32(128);
  if (n > 200) return null;
  const tags: Record<string, TagEntry> = {};
  for (let i = 0; i < n; i++) {
    const o = 132 + i * 12;
    if (o + 12 > bytes.length) break;
    tags[tag4(bytes, o)] = { off: v.getUint32(o + 4), size: v.getUint32(o + 8) };
  }
  return tags;
}

export function iccDescription(bytes: Uint8Array): string | null {
  try {
    const tags = readTags(bytes);
    const d = tags?.desc;
    if (!d) return null;
    const v = dv(bytes);
    const type = tag4(bytes, d.off);
    if (type === "desc") {
      const len = v.getUint32(d.off + 8);
      let s = "";
      for (let i = 0; i < len - 1; i++) s += String.fromCharCode(bytes[d.off + 12 + i]);
      return s.trim();
    }
    if (type === "mluc") {
      const n = v.getUint32(d.off + 8);
      if (n < 1) return null;
      const len = v.getUint32(d.off + 20);
      const off = v.getUint32(d.off + 24);
      let s = "";
      for (let i = 0; i < len; i += 2) s += String.fromCharCode(v.getUint16(d.off + off + i));
      return s.trim();
    }
  } catch {
    /* ignore */
  }
  return null;
}

type Curve = (x: number) => number;

function readCurve(bytes: Uint8Array, e: TagEntry): Curve | null {
  const v = dv(bytes);
  const type = tag4(bytes, e.off);
  if (type === "curv") {
    const n = v.getUint32(e.off + 8);
    if (n === 0) return (x) => x;
    if (n === 1) {
      const g = v.getUint16(e.off + 12) / 256;
      return (x) => Math.pow(x, g);
    }
    const tbl = new Float64Array(n);
    for (let i = 0; i < n; i++) tbl[i] = v.getUint16(e.off + 12 + i * 2) / 65535;
    return (x) => {
      const p = Math.max(0, Math.min(1, x)) * (n - 1);
      const i = Math.floor(p);
      const f = p - i;
      return i >= n - 1 ? tbl[n - 1] : tbl[i] * (1 - f) + tbl[i + 1] * f;
    };
  }
  if (type === "para") {
    const ft = v.getUint16(e.off + 8);
    const pr: number[] = [];
    const counts = [1, 3, 4, 5, 7];
    for (let i = 0; i < (counts[ft] ?? 0); i++) pr.push(v.getInt32(e.off + 12 + i * 4) / 65536);
    const [g, a, b, c, d, ee, f] = pr;
    switch (ft) {
      case 0:
        return (x) => Math.pow(x, g);
      case 1:
        return (x) => (x >= -b / a ? Math.pow(a * x + b, g) : 0);
      case 2:
        return (x) => (x >= -b / a ? Math.pow(a * x + b, g) + c : c);
      case 3:
        return (x) => (x >= d ? Math.pow(a * x + b, g) : c * x);
      case 4:
        return (x) => (x >= d ? Math.pow(a * x + b, g) + ee : c * x + f);
    }
  }
  return null;
}

function readXYZ(bytes: Uint8Array, e: TagEntry): number[] | null {
  if (tag4(bytes, e.off) !== "XYZ ") return null;
  const v = dv(bytes);
  return [0, 1, 2].map((i) => v.getInt32(e.off + 8 + i * 4) / 65536);
}

// XYZ (D50) -> tiesinis sRGB
const XYZ2SRGB = [3.1338561, -1.6168667, -0.4906146, -0.9787684, 1.9161415, 0.033454, 0.0719453, -0.2289914, 1.4052427];

export interface IccConverter {
  convert(data: Uint8ClampedArray): void;
}

let encodeLut: Uint8Array | null = null;
function getEncodeLut() {
  if (encodeLut) return encodeLut;
  const N = 16384;
  encodeLut = new Uint8Array(N + 1);
  for (let i = 0; i <= N; i++) {
    const l = i / N;
    const e = l <= 0.0031308 ? 12.92 * l : 1.055 * Math.pow(l, 1 / 2.4) - 0.055;
    encodeLut[i] = Math.round(Math.max(0, Math.min(1, e)) * 255);
  }
  return encodeLut;
}

/** Sukuria konverterį iš matricinio/TRC RGB profilio į sRGB. Grąžina null, jei profilis neatpažįstamas. */
export function createConverter(bytes: Uint8Array): IccConverter | null {
  try {
    const tags = readTags(bytes);
    if (!tags) return null;
    if (tag4(bytes, 16) !== "RGB ") return null;
    if (!tags.rXYZ || !tags.gXYZ || !tags.bXYZ || !tags.rTRC || !tags.gTRC || !tags.bTRC) return null;
    const r = readXYZ(bytes, tags.rXYZ);
    const g = readXYZ(bytes, tags.gXYZ);
    const b = readXYZ(bytes, tags.bXYZ);
    const cr = readCurve(bytes, tags.rTRC);
    const cg = readCurve(bytes, tags.gTRC);
    const cb = readCurve(bytes, tags.bTRC);
    if (!r || !g || !b || !cr || !cg || !cb) return null;
    // M = XYZ2SRGB * [r g b]
    const P = [r[0], g[0], b[0], r[1], g[1], b[1], r[2], g[2], b[2]];
    const M = new Float64Array(9);
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++) {
        let s = 0;
        for (let k = 0; k < 3; k++) s += XYZ2SRGB[i * 3 + k] * P[k * 3 + j];
        M[i * 3 + j] = s;
      }
    const lr = new Float32Array(256),
      lg = new Float32Array(256),
      lb = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      lr[i] = cr(i / 255);
      lg[i] = cg(i / 255);
      lb[i] = cb(i / 255);
    }
    const enc = getEncodeLut();
    const N = 16384;
    return {
      convert(d) {
        for (let i = 0; i < d.length; i += 4) {
          const R = lr[d[i]],
            G = lg[d[i + 1]],
            B = lb[d[i + 2]];
          let o0 = M[0] * R + M[1] * G + M[2] * B;
          let o1 = M[3] * R + M[4] * G + M[5] * B;
          let o2 = M[6] * R + M[7] * G + M[8] * B;
          o0 = o0 < 0 ? 0 : o0 > 1 ? 1 : o0;
          o1 = o1 < 0 ? 0 : o1 > 1 ? 1 : o1;
          o2 = o2 < 0 ? 0 : o2 > 1 ? 1 : o2;
          d[i] = enc[(o0 * N + 0.5) | 0];
          d[i + 1] = enc[(o1 * N + 0.5) | 0];
          d[i + 2] = enc[(o2 * N + 0.5) | 0];
        }
      },
    };
  } catch {
    return null;
  }
}

export function isSrgbName(name: string): boolean {
  return name.trim().toLowerCase().startsWith("srgb iec61966-2.1");
}

export function analyzeProfile(bytes: Uint8Array) {
  const name = iccDescription(bytes) ?? "Nežinomas profilis";
  return { name, isSrgb: isSrgbName(name), convertible: createConverter(bytes) !== null };
}

// ---- Profilių ištraukimas iš failų ----

export function iccFromJpeg(buf: Uint8Array): Uint8Array | null {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  const chunks: { seq: number; data: Uint8Array }[] = [];
  let total = 1;
  let o = 2;
  while (o + 4 < buf.length) {
    if (buf[o] !== 0xff) break;
    const m = buf[o + 1];
    if (m === 0xda || m === 0xd9) break;
    const len = (buf[o + 2] << 8) | buf[o + 3];
    if (m === 0xe2 && len > 16) {
      let id = "";
      for (let i = 0; i < 11; i++) id += String.fromCharCode(buf[o + 4 + i]);
      if (id === "ICC_PROFILE") {
        chunks.push({ seq: buf[o + 16], data: buf.subarray(o + 18, o + 2 + len) });
        total = buf[o + 17];
      }
    }
    o += 2 + len;
  }
  if (!chunks.length || chunks.length < total) return chunks.length ? mergeChunks(chunks) : null;
  return mergeChunks(chunks);
}

function mergeChunks(chunks: { seq: number; data: Uint8Array }[]) {
  chunks.sort((a, b) => a.seq - b.seq);
  const len = chunks.reduce((s, c) => s + c.data.length, 0);
  const out = new Uint8Array(len);
  let p = 0;
  for (const c of chunks) {
    out.set(c.data, p);
    p += c.data.length;
  }
  return out;
}

export function iccFromPng(buf: Uint8Array): Uint8Array | null {
  const v = dv(buf);
  let o = 8;
  while (o + 8 < buf.length) {
    const len = v.getUint32(o);
    const type = tag4(buf, o + 4);
    if (type === "iCCP") {
      let p = o + 8;
      while (buf[p] !== 0 && p < o + 8 + 80) p++;
      try {
        return unzlibSync(buf.subarray(p + 2, o + 8 + len));
      } catch {
        return null;
      }
    }
    if (type === "IDAT" || type === "IEND") return null;
    o += 12 + len;
  }
  return null;
}

export function iccFromHeic(buf: Uint8Array): Uint8Array | null {
  const v = dv(buf);
  const lim = Math.min(buf.length - 16, 1 << 20);
  for (let i = 4; i < lim; i++) {
    if (buf[i] === 0x63 && buf[i + 1] === 0x6f && buf[i + 2] === 0x6c && buf[i + 3] === 0x72 && tag4(buf, i + 4) === "prof") {
      const size = v.getUint32(i - 4);
      if (size > 16 && size < 5_000_000) return buf.slice(i + 8, i - 4 + size);
    }
  }
  return null;
}

// ---- sRGB IEC61966-2.1 profilio generavimas (ICC v2) ----

let srgbProfile: Uint8Array | null = null;

export function getSrgbProfile(): Uint8Array {
  if (srgbProfile) return srgbProfile;
  const desc = "sRGB IEC61966-2.1";
  const cprt = "Public Domain";
  const s15 = (x: number) => Math.round(x * 65536);
  const tagsList: { sig: string; data: Uint8Array }[] = [];
  const mk = (n: number) => new Uint8Array(n);
  const wr = (a: Uint8Array) => dv(a);

  // desc
  {
    const d = mk(12 + desc.length + 1 + 4 + 4 + 2 + 1 + 67);
    const v = wr(d);
    d.set([100, 101, 115, 99], 0);
    v.setUint32(8, desc.length + 1);
    for (let i = 0; i < desc.length; i++) d[12 + i] = desc.charCodeAt(i);
    tagsList.push({ sig: "desc", data: d });
  }
  {
    const d = mk(8 + cprt.length + 1);
    d.set([116, 101, 120, 116], 0);
    for (let i = 0; i < cprt.length; i++) d[8 + i] = cprt.charCodeAt(i);
    tagsList.push({ sig: "cprt", data: d });
  }
  const xyz = (sig: string, x: number, y: number, z: number) => {
    const d = mk(20);
    const v = wr(d);
    d.set([88, 89, 90, 32], 0);
    v.setInt32(8, s15(x));
    v.setInt32(12, s15(y));
    v.setInt32(16, s15(z));
    tagsList.push({ sig, data: d });
  };
  xyz("wtpt", 0.9642, 1.0, 0.8249);
  xyz("rXYZ", 0.4360747, 0.2225045, 0.0139322);
  xyz("gXYZ", 0.3850649, 0.7168786, 0.0971045);
  xyz("bXYZ", 0.1430804, 0.0606169, 0.7141733);
  const N = 1024;
  const curve = mk(12 + N * 2);
  {
    const v = wr(curve);
    curve.set([99, 117, 114, 118], 0);
    v.setUint32(8, N);
    for (let i = 0; i < N; i++) {
      const x = i / (N - 1);
      const l = x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
      v.setUint16(12 + i * 2, Math.round(l * 65535));
    }
  }
  const pad4 = (n: number) => (n + 3) & ~3;
  const count = tagsList.length + 3;
  let off = 128 + 4 + count * 12;
  const layout: { sig: string; off: number; size: number; data: Uint8Array }[] = [];
  for (const t of tagsList) {
    layout.push({ sig: t.sig, off, size: t.data.length, data: t.data });
    off += pad4(t.data.length);
  }
  const curveOff = off;
  for (const sig of ["rTRC", "gTRC", "bTRC"]) layout.push({ sig, off: curveOff, size: curve.length, data: new Uint8Array(0) });
  off += pad4(curve.length);
  const out = new Uint8Array(off);
  const v = dv(out);
  v.setUint32(0, off);
  out.set([0x6c, 0x63, 0x6d, 0x73], 4);
  v.setUint32(8, 0x02100000);
  out.set([109, 110, 116, 114], 12); // mntr
  out.set([82, 71, 66, 32], 16); // RGB
  out.set([88, 89, 90, 32], 20); // XYZ
  v.setUint16(24, 2009);
  v.setUint16(26, 1);
  v.setUint16(28, 1);
  out.set([97, 99, 115, 112], 36); // acsp
  out.set([77, 83, 70, 84], 40); // MSFT
  out.set([73, 69, 67, 32], 48); // IEC
  out.set([115, 82, 71, 66], 52); // sRGB
  v.setInt32(68, s15(0.9642));
  v.setInt32(72, s15(1));
  v.setInt32(76, s15(0.8249));
  out.set([72, 80, 32, 32], 80);
  v.setUint32(128, count);
  layout.forEach((t, i) => {
    const o = 132 + i * 12;
    out.set([...t.sig].map((c) => c.charCodeAt(0)), o);
    v.setUint32(o + 4, t.off);
    v.setUint32(o + 8, t.size);
    if (t.data.length) out.set(t.data, t.off);
  });
  out.set(curve, curveOff);
  srgbProfile = out;
  return out;
}
