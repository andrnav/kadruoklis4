import type { Photo, ExportSnapshot } from "../types";
import { computeGeo, effectiveCm } from "./geometry";
import { createAutprint, type Channel } from "./noritsu";

export type Line = { photo: Photo; paper: string; format: string; fit: string; qty: string; large: boolean; real: boolean };
export const title = (format: string) => format.replace("X", "x");
export const dimensions = (c: Channel) => {
  const { widthMm: w, lengthMm: h } = c.sizes[0];
  return [Math.min(w, h), Math.max(w, h)];
};
export function initialLine(photo: Photo, channels: Channel[]): Line {
  const cm = effectiveCm(photo);
  const large = !!cm && Math.min(...cm) > 30.5;
  let format = "";
  if (cm && !large) {
    const mm = [Math.min(...cm) * 10, Math.max(...cm) * 10];
    const equal = (ab: number[]) => ab.length === 2 && ab.every((v, i) => Math.abs(v - mm[i]) < 0.01);
    const match =
      channels.find((c) => equal(dimensions(c))) ??
      channels.find((c) => equal(c.format.split("X").map((n) => Number(n) * 10))) ??
      channels.find((c) =>
        equal({ A4: [210, 297], A3: [297, 420], "15X23": [152, 230], "15X45": [152, 450] }[c.format] ?? []),
      );
    format = match?.format ?? "";
  }
  return {
    photo,
    large,
    format,
    paper: "",
    qty: String(photo.copies),
    fit: photo.mode === "fit" ? "Overall" : photo.mode === "real" ? "Real Size" : "Cut",
    real: photo.mode === "real",
  };
}
export function optionsFor(row: Line, channels: Channel[]) {
  return channels.filter((c) => c.format === row.format && c.paper === row.paper);
}
export function selectedChannel(row: Line, channels: Channel[]) {
  const opts = optionsFor(row, channels);
  return opts.length === 1 ? opts[0] : opts.find((c) => c.fit === row.fit);
}
export function printFolder(c: Channel) {
  return title(c.format) + c.paper + (c.fit === "Overall" ? "_OV" : c.fit === "Real Size" ? "_RS" : "");
}
export function otherFolder(_photo: Photo) {
  // Visos didesnės nuotraukos eksportuojamos į vieną Mimaki aplanką.
  // Joms autprint.mrk negeneruojamas.
  return "Mimaki";
}
export function manifests(done: ExportSnapshot[]) {
  const groups = new Map<string, ExportSnapshot[]>();
  for (const s of done)
    if (s.print) {
      if (!groups.has(s.folder)) groups.set(s.folder, []);
      groups.get(s.folder)!.push(s);
    }
  return Array.from(groups, ([folder, items]) => {
    const { channel } = items[0].print!;
    if (items.some((s) => s.print!.channel !== channel)) throw Error("Viename aplanke yra skirtingų kanalų");
    const text = createAutprint(
      items.map((s) => ({ name: s.fileName, qty: s.photo.copies })),
      channel,
      {},
    );
    return { path: folder + "/autprint.mrk", text };
  });
}
