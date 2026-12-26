/** Įrašo DPI (JFIF) ir ICC profilį į jau sugeneruotą JPG. */
export function finalizeJpeg(src: Uint8Array, dpi: number | null, icc: Uint8Array | null): Uint8Array {
  if (src[0] !== 0xff || src[1] !== 0xd8) return src;
  // pašaliname naršyklės įterptus APP0 (JFIF) ir ICC (APP2) segmentus – jie bus sukurti iš naujo
  let rest = 2;
  while (rest + 4 < src.length && src[rest] === 0xff) {
    const m = src[rest + 1];
    const len = (src[rest + 2] << 8) | src[rest + 3];
    const isIcc = m === 0xe2 && src[rest + 4] === 0x49 && src[rest + 5] === 0x43 && src[rest + 6] === 0x43;
    if (m === 0xe0 || isIcc) rest += 2 + len;
    else break;
  }
  const d = dpi && dpi > 0 ? Math.min(65535, Math.round(dpi)) : 0;
  const app0 = new Uint8Array(18);
  app0.set([0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1]);
  app0[11] = d ? 1 : 0;
  const x = d || 1;
  app0[12] = x >> 8;
  app0[13] = x & 255;
  app0[14] = x >> 8;
  app0[15] = x & 255;
  const parts: Uint8Array[] = [new Uint8Array([0xff, 0xd8]), app0];
  if (icc && icc.length) {
    const max = 65519 - 14 + 14 - 14; // 65519 duomenų baitų viename segmente
    const chunk = Math.min(max, 65519);
    const n = Math.ceil(icc.length / chunk);
    for (let i = 0; i < n; i++) {
      const data = icc.subarray(i * chunk, (i + 1) * chunk);
      const seg = new Uint8Array(2 + 2 + 12 + 2 + data.length);
      const len = 2 + 12 + 2 + data.length;
      seg[0] = 0xff;
      seg[1] = 0xe2;
      seg[2] = len >> 8;
      seg[3] = len & 255;
      seg.set([0x49, 0x43, 0x43, 0x5f, 0x50, 0x52, 0x4f, 0x46, 0x49, 0x4c, 0x45, 0], 4);
      seg[16] = i + 1;
      seg[17] = n;
      seg.set(data, 18);
      parts.push(seg);
    }
  }
  parts.push(src.subarray(rest));
  const total = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
