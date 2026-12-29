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
  group?: "Noritsu" | "Mimaki";
  visible?: boolean; // ar rodyti pagrindinės juostos formato sąraše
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
  autprint: boolean;
  machine: "3201SD" | "3701HD";
  rename: RenameSettings;
  formats: PhysFormat[];
  formatCatalogVersion?: number;
  quality: QualityLevel[];
  parallelExport: boolean;
  calibrationMeasuredCm: number | null; // realiai liniuote išmatuotas 30 cm kontrolinės atkarpos ilgis
}

export const DEFAULT_FORMATS: PhysFormat[] = [
  { id: "noritsu-1", name: "9x13", w: 8.9, h: 12.7, group: "Noritsu", visible: true },
  { id: "noritsu-2", name: "10x13", w: 9.5, h: 12.7, group: "Noritsu", visible: true },
  { id: "noritsu-3", name: "10x15", w: 10.2, h: 15.2, group: "Noritsu", visible: true },
  { id: "noritsu-4", name: "11x15", w: 11.4, h: 15.2, group: "Noritsu", visible: false },
  { id: "noritsu-5", name: "13x13", w: 12.7, h: 12.7, group: "Noritsu", visible: false },
  { id: "noritsu-6", name: "13x18", w: 12.7, h: 17.8, group: "Noritsu", visible: true },
  { id: "noritsu-7", name: "13x19", w: 12.7, h: 18.8, group: "Noritsu", visible: false },
  { id: "noritsu-8", name: "13x23", w: 12.7, h: 22.8, group: "Noritsu", visible: false },
  { id: "noritsu-9", name: "13x25", w: 12.7, h: 25, group: "Noritsu", visible: false },
  { id: "noritsu-10", name: "13x38", w: 12.7, h: 38, group: "Noritsu", visible: false },
  { id: "noritsu-11", name: "15x15", w: 15.2, h: 15.2, group: "Noritsu", visible: true },
  { id: "noritsu-12", name: "15x20", w: 15.2, h: 20.3, group: "Noritsu", visible: false },
  { id: "noritsu-13", name: "15x21", w: 15.2, h: 21, group: "Noritsu", visible: true },
  { id: "noritsu-14", name: "15x23", w: 15.2, h: 22.8, group: "Noritsu", visible: true },
  { id: "noritsu-15", name: "15x25", w: 15.2, h: 25, group: "Noritsu", visible: false },
  { id: "noritsu-16", name: "15x30", w: 15.2, h: 30.5, group: "Noritsu", visible: false },
  { id: "noritsu-17", name: "20x30", w: 20.3, h: 30.5, group: "Noritsu", visible: true },
  { id: "noritsu-18", name: "A4", w: 21, h: 30.5, group: "Noritsu", visible: true },
  { id: "noritsu-19", name: "30x30", w: 30.5, h: 30.5, group: "Noritsu", visible: true },
  { id: "noritsu-20", name: "30x40", w: 30.5, h: 40, group: "Noritsu", visible: true },
  { id: "noritsu-21", name: "30x40", w: 30.5, h: 40.5, group: "Noritsu", visible: false },
  { id: "noritsu-22", name: "A3", w: 30.5, h: 42, group: "Noritsu", visible: true },
  { id: "noritsu-23", name: "30x45", w: 30.5, h: 45, group: "Noritsu", visible: true },
  { id: "noritsu-24", name: "30x46", w: 30.5, h: 46, group: "Noritsu", visible: false },
  { id: "noritsu-25", name: "30x54", w: 30.5, h: 54, group: "Noritsu", visible: false },
  { id: "noritsu-26", name: "30x60", w: 30.5, h: 60, group: "Noritsu", visible: false },
  { id: "noritsu-27", name: "30x90", w: 30.5, h: 90, group: "Noritsu", visible: false },
  { id: "mimaki-1", name: "40x60", w: 40, h: 60, group: "Mimaki", visible: true },
  { id: "mimaki-2", name: "50x75", w: 50, h: 75, group: "Mimaki", visible: true },
  { id: "mimaki-3", name: "60x90", w: 60, h: 90, group: "Mimaki", visible: true },
  { id: "mimaki-4", name: "70x105", w: 70, h: 105, group: "Mimaki", visible: false },
  { id: "mimaki-5", name: "80x120", w: 80, h: 120, group: "Mimaki", visible: true },
  { id: "mimaki-6", name: "90x135", w: 90, h: 135, group: "Mimaki", visible: true },
  { id: "mimaki-7", name: "100x150", w: 100, h: 150, group: "Mimaki", visible: false },
  { id: "mimaki-8", name: "40x53", w: 40, h: 53, group: "Mimaki", visible: false },
  { id: "mimaki-9", name: "50x67", w: 50, h: 67, group: "Mimaki", visible: false },
  { id: "mimaki-10", name: "60x80", w: 60, h: 80, group: "Mimaki", visible: true },
  { id: "mimaki-11", name: "70x93", w: 70, h: 93, group: "Mimaki", visible: false },
  { id: "mimaki-12", name: "80x107", w: 80, h: 107, group: "Mimaki", visible: false },
  { id: "mimaki-13", name: "90x120", w: 90, h: 120, group: "Mimaki", visible: false },
  { id: "mimaki-14", name: "40x40", w: 40, h: 40, group: "Mimaki", visible: false },
  { id: "mimaki-15", name: "50x50", w: 50, h: 50, group: "Mimaki", visible: false },
  { id: "mimaki-16", name: "60x60", w: 60, h: 60, group: "Mimaki", visible: false },
  { id: "mimaki-17", name: "70x70", w: 70, h: 70, group: "Mimaki", visible: false },
  { id: "mimaki-18", name: "80x80", w: 80, h: 80, group: "Mimaki", visible: false },
  { id: "mimaki-19", name: "90x90", w: 90, h: 90, group: "Mimaki", visible: false },
  { id: "mimaki-20", name: "100x100", w: 100, h: 100, group: "Mimaki", visible: false },
];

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
  autprint: false,
  machine: "3201SD",
  rename: { enabled: false, prefix: "foto_", start: 1, digits: 3 },
  formats: DEFAULT_FORMATS,
  formatCatalogVersion: 2,
  quality: DEFAULT_QUALITY,
  parallelExport: false,
  calibrationMeasuredCm: null,
};

/** Eksporto užduoties vienos nuotraukos momentinė kopija. */
export interface ExportSnapshot {
  print?: { channel: number };
  photo: Photo;
  fileName: string; // be aplanko
  folder: string; // "" jei šaknis
  embedSrgb: boolean;
  quality: number;
}
