export type CropMode = "free" | "crop" | "fit" | "real" | "edge";
export type FilterType = "none" | "bw" | "sepia";
export type SrcKind = "jpg" | "png" | "tiff" | "heic" | "pdf";
export type Orient = "auto" | "h" | "v";

export interface Adjust {
  brightness: number;
  contrast: number;
  highlights: number;
  shadows: number;
  saturation: number;
}

export const DEFAULT_ADJ: Adjust = { brightness: 0, contrast: 0, highlights: 0, shadows: 0, saturation: 0 };

export interface PhysFormat {
  id: string;
  name: string;
  w: number; // cm (trumpesnė kraštinė)
  h: number; // cm (ilgesnė kraštinė)
}

export interface IccInfo {
  name: string;
  isSrgb: boolean;
  convertible: boolean;
}

/** Visi nuo raiškos nepriklausomi nuotraukos redagavimo duomenys. */
export interface Photo {
  id: string;
  srcId: string; // originalo failo raktas (PDF puslapiai dalinasi tuo pačiu)
  name: string;
  kind: SrcKind;
  pdfPage?: number;
  bytes: number;
  origW: number;
  origH: number;
  icc: IccInfo | null;

  mode: CropMode;
  formatId: string | null; // null = nestandartinis arba nepasirinktas
  fmtName: string; // rodomas pavadinimas
  fmtW: number | null; // cm (trumpesnė)
  fmtH: number | null; // cm (ilgesnė)
  orient: Orient;
  rot90: 0 | 1 | 2 | 3;
  angle: number; // laipsniai, -15..15
  cx: number; // kadro centras, normalizuotas pasuktame (90°) vaizde
  cy: number;
  zoom: number; // >=1, tik KADRAVIMAS / REAL SIZE
  freeW: number; // normalizuotas kadro plotis (LAISVAS)
  freeH: number;
  rsDpi: 300 | 320;
  cutline: boolean;

  copies: number;
  filter: FilterType;
  adj: Adjust;
  jpgBpp?: number; // JPG suspaudimo įvertis (bitai / pikselį)
}

export interface QualityLevel {
  id: string;
  name: string;
  minDpi: number;
  color: string;
}

export interface RenameSettings {
  enabled: boolean;
  prefix: string;
  start: number;
  digits: number;
}

export interface Settings {
  theme: "dark" | "light";
  view: "printbox" | "lightroom";
  jpgQuality: number; // 0.5 - 1
  rsDpi: 300 | 320;
  embedSrgb: boolean;
  zipMode: "byFormat" | "flat";
  rename: RenameSettings;
  formats: PhysFormat[];
  quality: QualityLevel[];
  parallelExport: boolean;
  calibrationMeasuredCm: number | null; // realiai liniuote išmatuotas 30 cm kontrolinės atkarpos ilgis
}

export const DEFAULT_FORMATS: PhysFormat[] = [
  ["9x13", 8.9, 12.7],
  ["10x15", 10.2, 15.2],
  ["13x18", 12.7, 17.8],
  ["15x21", 15.2, 21],
  ["15x23", 15.2, 23],
  ["20x30", 20.3, 30.5],
  ["A4", 21, 29.7],
  ["A3", 29.7, 42],
  ["30x40", 30.5, 40],
  ["30x45", 30.5, 45],
  ["40x60", 40, 60],
  ["50x75", 50, 75],
  ["60x90", 60, 90],
  ["80x120", 80, 120],
  ["90x120", 90, 120],
].map(([name, w, h], i) => ({ id: "f" + i, name: name as string, w: w as number, h: h as number }));

export const DEFAULT_QUALITY: QualityLevel[] = [
  { id: "q0", name: "Tinkama gaminti", minDpi: 180, color: "#16a34a" },
  { id: "q1", name: "Ribinė kokybė", minDpi: 120, color: "#d99a00" },
  { id: "q2", name: "Nerekomenduojama", minDpi: 0, color: "#dc2626" },
];

export const DEFAULT_SETTINGS: Settings = {
  theme: "light",
  view: "printbox",
  jpgQuality: 0.99,
  rsDpi: 320,
  embedSrgb: true,
  zipMode: "byFormat",
  rename: { enabled: false, prefix: "foto_", start: 1, digits: 3 },
  formats: DEFAULT_FORMATS,
  quality: DEFAULT_QUALITY,
  parallelExport: false,
  calibrationMeasuredCm: null,
};

/** Eksporto užduoties vienos nuotraukos momentinė kopija. */
export interface ExportSnapshot {
  photo: Photo;
  fileName: string; // be aplanko
  folder: string; // "" jei šaknis
  embedSrgb: boolean;
  quality: number;
}
