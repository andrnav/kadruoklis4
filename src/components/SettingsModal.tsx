import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { clearMemory } from "../lib/cache";
import { dbClearAll } from "../lib/db";
import { setSettings, setState, toast, useStore } from "../store";
import { DEFAULT_FORMATS, DEFAULT_QUALITY, type PhysFormat, type QualityLevel } from "../types";

type Tab = "general" | "formats" | "quality";

function Row({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <div className="bd-b flex items-center gap-4 py-2.5">
      <div className="flex-1">
        <div className="font-bold">{label}</div>
        {hint && <div className="t-muted text-xs">{hint}</div>}
      </div>
      {children}
    </div>
  );
}

function General() {
  const s = useStore((x) => x.settings);
  const R = s.rename;
  const [calibrationOpen, setCalibrationOpen] = useState(false);
  return (
    <div>
      <Row label="Tema">
        <div className="seg">
          <button className={s.theme === "dark" ? "on" : ""} onClick={() => setSettings({ theme: "dark" })}>Tamsi</button>
          <button className={s.theme === "light" ? "on" : ""} onClick={() => setSettings({ theme: "light" })}>Šviesi</button>
        </div>
      </Row>
      <Row label="Darbo režimas">
        <div className="seg">
          <button className={s.view === "printbox" ? "on" : ""} onClick={() => setSettings({ view: "printbox" })}>Printbox</button>
          <button className={s.view === "lightroom" ? "on" : ""} onClick={() => setSettings({ view: "lightroom" })}>Lightroom</button>
        </div>
      </Row>
      <Row label="JPG kokybė" hint="Eksportuojamų failų suspaudimo kokybė">
        <div className="flex w-56 items-center gap-2">
          <input type="range" className="rng" min={50} max={100} value={Math.round(s.jpgQuality * 100)} onChange={(e) => setSettings({ jpgQuality: +e.target.value / 100 })} />
          <b className="w-10 text-right tabular-nums">{Math.round(s.jpgQuality * 100)}%</b>
        </div>
      </Row>
      <Row label="Ekrano kalibravimas" hint="100 % režimas rodys visą galutinį spaudos failą tikru fiziniu masteliu. Kiekvieną monitorių kalibruok atskirai.">
        <div className="flex items-center gap-3">
          <span className="text-sm t-muted">
            {s.calibrationMeasuredCm ? `Kalibruota: ${s.calibrationMeasuredCm} cm` : "Dar nekalibruota"}
          </span>
          <button className="btn btn-sm" onClick={() => setCalibrationOpen(true)}>Kalibruoti ekraną</button>
        </div>
      </Row>
      {calibrationOpen ? (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) setCalibrationOpen(false); }}>
          <div className="w-[min(96vw,1500px)] max-w-none rounded-2xl border border-[var(--border)] bg-[var(--panel)] p-5 shadow-2xl">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold">Ekrano kalibravimas</h3>
                <p className="t-muted text-sm">Liniuote išmatuok visą kontrolinę atkarpą ir įrašyk tikrą ilgį.</p>
              </div>
              <button className="btn btn-sm" onClick={() => setCalibrationOpen(false)}>Uždaryti</button>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--panel)] p-4">
              <div className="mb-3 flex items-center justify-between text-sm t-muted">
                <span>Kontrolinė atkarpa</span>
                <b className="text-base">30 cm</b>
              </div>
              <div className="w-full overflow-x-auto pb-2">
                <div className="relative h-16" style={{ width: "1133.86px", maxWidth: "none" }}>
                  <div className="absolute left-0 right-0 top-7 h-[2px] bg-current" />
                  <div className="absolute left-0 top-2 h-12 w-[2px] bg-current" />
                  <div className="absolute right-0 top-2 h-12 w-[2px] bg-current" />
                  {Array.from({ length: 5 }, (_, i) => (
                    <div key={i} className="absolute top-5 h-5 w-px bg-current/60" style={{ left: `${(i + 1) * 100 / 6}%` }} />
                  ))}
                  <span className="absolute left-0 top-12 text-[10px] t-muted">0 cm</span>
                  <span className="absolute right-0 top-12 text-[10px] t-muted">30 cm</span>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <label className="text-sm font-semibold" htmlFor="screen-calibration-measured">Išmatuotas ilgis</label>
                <input
                  id="screen-calibration-measured"
                  className="field field-sm w-28"
                  type="number"
                  min={1}
                  max={100}
                  step={0.1}
                  placeholder="Pvz. 30"
                  value={s.calibrationMeasuredCm ?? ""}
                  onChange={(e) => {
                    const value = e.target.value.trim();
                    setSettings({ calibrationMeasuredCm: value === "" ? null : Math.max(1, Math.min(100, Number(value) || 1)) });
                  }}
                />
                <span className="t-muted text-sm">cm</span>
                {s.calibrationMeasuredCm ? (
                  <button className="btn btn-sm" onClick={() => setSettings({ calibrationMeasuredCm: null })}>Atstatyti</button>
                ) : null}
              </div>
              <p className="mt-3 text-xs t-muted">
                {s.calibrationMeasuredCm
                  ? `Kalibracija išsaugota: 30 cm atkarpa šiame ekrane išmatuota kaip ${s.calibrationMeasuredCm} cm.`
                  : "Dar nekalibruota. Įrašyk liniuote išmatuotą atkarpos ilgį."}
              </p>
            </div>
            <div className="mt-4 flex justify-end">
              <button className="btn btn-primary" onClick={() => setCalibrationOpen(false)}>Išsaugoti ir uždaryti</button>
            </div>
          </div>
        </div>
      ) : null}
      <Row label="REAL SIZE DPI" hint="Numatytasis naujoms nuotraukoms">
        <div className="seg">
          {([300, 320] as const).map((d) => (
            <button key={d} className={s.rsDpi === d ? "on" : ""} onClick={() => setSettings({ rsDpi: d })}>{d}</button>
          ))}
        </div>
      </Row>
      <Row label="Eksportuojant įrašyti sRGB IEC61966-2.1 profilį" hint="Kiti atpažinti profiliai konvertuojami į sRGB. Be profilio failai lieka be profilio.">
        <input type="checkbox" className="h-5 w-5" checked={s.embedSrgb} onChange={(e) => setSettings({ embedSrgb: e.target.checked })} />
      </Row>
      <Row label="Generuoti autprint.mrk" hint="Prieš ZIP eksportą patikrinsite paviršius, formatus ir kiekius. Kiekvienas kanalas turės savo aplanką.">
        <input type="checkbox" aria-label="Generuoti autprint.mrk" className="h-5 w-5" checked={s.autprint} onChange={e => setSettings({autprint:e.target.checked})} />
      </Row>
      {!s.autprint && <Row label="ZIP aplankų struktūra">
        <div className="seg">
          <button className={s.zipMode === "byFormat" ? "on" : ""} onClick={() => setSettings({ zipMode: "byFormat" })}>Skirstyti pagal formatus</button>
          <button className={s.zipMode === "flat" ? "on" : ""} onClick={() => setSettings({ zipMode: "flat" })}>Visos viename aplanke</button>
        </div>
      </Row>}
      <Row label="Failų pervadinimas" hint="Taikoma tik eksportuojamiems failams">
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1 font-semibold">
            <input type="checkbox" checked={R.enabled} onChange={(e) => setSettings({ rename: { ...R, enabled: e.target.checked } })} /> Įjungta
          </label>
          <input className="field field-sm w-24" value={R.prefix} onChange={(e) => setSettings({ rename: { ...R, prefix: e.target.value } })} title="Priešdėlis" />
          <input className="field field-sm w-16" type="number" min={0} value={R.start} onChange={(e) => setSettings({ rename: { ...R, start: +e.target.value || 0 } })} title="Pradinis numeris" />
          <input className="field field-sm w-14" type="number" min={1} max={8} value={R.digits} onChange={(e) => setSettings({ rename: { ...R, digits: Math.max(1, Math.min(8, +e.target.value || 1)) } })} title="Skaitmenų kiekis" />
        </div>
      </Row>
      <Row label="Projektas ir laikini duomenys" hint="Originalai, miniatiūros ir redagavimo parametrai saugomi tik šiame kompiuteryje (IndexedDB).">
        <button
          className="btn btn-danger"
          onClick={async () => {
            if (!confirm("Išvalyti projektą, visas nuotraukas ir laikinus duomenis?")) return;
            await dbClearAll();
            clearMemory();
            setState({ photos: [], activeId: null, selected: new Set(), viewer: null });
            toast("Projektas išvalytas", "ok");
          }}
        >
          <Trash2 size={14} /> Išvalyti projektą
        </button>
      </Row>
    </div>
  );
}

function Formats() {
  const formats = useStore((x) => x.settings.formats);
  const set = (f: PhysFormat[]) => setSettings({ formats: f });
  const upd = (id: string, patch: Partial<PhysFormat>) =>
    set(formats.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  const move = (id: string, d: number) => {
    const i = formats.findIndex((f) => f.id === id);
    const group = formats[i]?.group ?? "Noritsu";
    const indices = formats.map((f, j) => ({ f, j })).filter(({ f }) => (f.group ?? "Noritsu") === group).map(({ j }) => j);
    const local = indices.indexOf(i);
    const target = indices[local + d];
    if (i < 0 || target == null) return;
    const copy = formats.slice();
    [copy[i], copy[target]] = [copy[target], copy[i]];
    set(copy);
  };
  const num = (v: string) => Math.max(0.1, parseFloat(v.replace(",", ".")) || 0.1);
  const add = (group: "Noritsu" | "Mimaki") =>
    set([...formats, { id: `${group.toLowerCase()}-${Date.now()}`, name: "Naujas", w: group === "Noritsu" ? 10 : 40, h: group === "Noritsu" ? 15 : 60, group, visible: true }]);

  const column = (group: "Noritsu" | "Mimaki") => {
    const items = formats.filter((f) => (f.group ?? "Noritsu") === group);
    const shown = items.filter((f) => f.visible !== false).length;
    return (
      <section className="min-w-0 rounded-xl border border-[var(--border)] p-3">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-black">{group}</h3>
            <div className="t-muted text-xs">Rodomi {shown} iš {items.length} formatų</div>
          </div>
          <button className="btn btn-sm" onClick={() => set(formats.map((f) => (f.group ?? "Noritsu") === group ? { ...f, visible: true } : f))}>Rodyti visus</button>
          <button className="btn btn-sm" onClick={() => set(formats.map((f) => (f.group ?? "Noritsu") === group ? { ...f, visible: false } : f))}>Slėpti visus</button>
          <button className="btn btn-sm btn-primary" onClick={() => add(group)}><Plus size={13} /> Pridėti</button>
        </div>
        <div className="mb-1 grid grid-cols-[24px_minmax(70px,1fr)_58px_58px_58px] items-center gap-1.5 px-1 text-[10px] font-bold t-muted">
          <span title="Rodyti pagrindinėje juostoje">Rod.</span>
          <span>Pavadinimas</span>
          <span>Plotis</span>
          <span>Aukštis</span>
          <span />
        </div>
        <div className="space-y-1">
          {items.map((f) => {
            const groupIndex = items.findIndex((x) => x.id === f.id);
            return (
              <div key={f.id} className={`grid grid-cols-[24px_minmax(70px,1fr)_58px_58px_58px] items-center gap-1.5 rounded-lg px-1 py-1 ${f.visible === false ? "opacity-55" : "bg-[var(--hover)]"}`}>
                <input
                  type="checkbox"
                  className="h-4 w-4 cursor-pointer"
                  checked={f.visible !== false}
                  onChange={(e) => upd(f.id, { visible: e.target.checked })}
                  aria-label={`Rodyti formatą ${f.name}`}
                  title="Rodyti pagrindinės juostos sąraše"
                />
                <input className="field min-w-0 px-2 text-sm" value={f.name} onChange={(e) => upd(f.id, { name: e.target.value })} aria-label="Formato pavadinimas" />
                <input className="field min-w-0 px-1 text-center text-xs tabular-nums" defaultValue={String(f.w).replace(".", ",")} key={f.id + "w" + f.w} onBlur={(e) => upd(f.id, { w: num(e.target.value) })} aria-label="Plotis centimetrais" />
                <input className="field min-w-0 px-1 text-center text-xs tabular-nums" defaultValue={String(f.h).replace(".", ",")} key={f.id + "h" + f.h} onBlur={(e) => upd(f.id, { h: num(e.target.value) })} aria-label="Aukštis centimetrais" />
                <div className="flex justify-end gap-0.5">
                  <button className="btn btn-sm btn-icon" onClick={() => move(f.id, -1)} disabled={groupIndex === 0} title="Aukštyn"><ArrowUp size={12} /></button>
                  <button className="btn btn-sm btn-icon" onClick={() => move(f.id, 1)} disabled={groupIndex === items.length - 1} title="Žemyn"><ArrowDown size={12} /></button>
                  <button className="btn btn-sm btn-icon btn-danger" onClick={() => set(formats.filter((x) => x.id !== f.id))} title="Pašalinti"><Trash2 size={12} /></button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    );
  };

  return (
    <div>
      <p className="t-muted mb-3 text-xs">Pažymėti formatai rodomi pagrindinės juostos „Fizinis formatas“ sąraše. Paslėpti formatai lieka kataloge ir eksporto lange.</p>
      <div className="flex flex-col gap-3">
        {column("Noritsu")}
        {column("Mimaki")}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button className="btn" onClick={() => confirm("Atstatyti numatytuosius formatus ir jų matomumą?") && set(DEFAULT_FORMATS)}>
          <RotateCcw size={14} /> Atstatyti numatytuosius formatus
        </button>
      </div>
    </div>
  );
}

function Quality() {
  const levels = useStore((x) => x.settings.quality);
  const set = (q: QualityLevel[]) => setSettings({ quality: q });
  const upd = (i: number, patch: Partial<QualityLevel>) => set(levels.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  return (
    <div>
      <div className="t-muted mb-2 text-xs">DPI ribos turi mažėti iš viršaus į apačią. Paskutinis lygis apima viską žemiau ankstesnės ribos.</div>
      <div className="t-muted mb-1 grid grid-cols-[1fr_110px_70px] gap-2 px-1 text-xs font-bold">
        <span>Pavadinimas</span>
        <span>Nuo DPI</span>
        <span>Spalva</span>
      </div>
      {levels.map((l, i) => (
        <div key={l.id} className="mb-1.5 grid grid-cols-[1fr_110px_70px] items-center gap-2">
          <input className="field" value={l.name} onChange={(e) => upd(i, { name: e.target.value })} />
          <input
            className="field"
            type="number"
            min={0}
            disabled={i === levels.length - 1}
            value={i === levels.length - 1 ? 0 : l.minDpi}
            onChange={(e) => upd(i, { minDpi: Math.max(0, +e.target.value || 0) })}
          />
          <input type="color" className="h-8 w-14 cursor-pointer rounded border-0 bg-transparent" value={l.color} onChange={(e) => upd(i, { color: e.target.value })} />
        </div>
      ))}
      <button className="btn mt-2" onClick={() => set(DEFAULT_QUALITY)}>
        <RotateCcw size={14} /> Numatytoji skalė
      </button>
    </div>
  );
}

export function SettingsModal() {
  const open = useStore((s) => s.settingsOpen);
  const [tab, setTab] = useState<Tab>("general");
  if (!open) return null;
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && setState({ settingsOpen: false })}>
      <div className="bd bg-panel flex max-h-[88vh] w-[860px] max-w-[94vw] flex-col rounded-2xl shadow-2xl">
        <div className="bd-b flex items-center gap-3 px-5 py-3">
          <div className="flex-1 text-lg font-black">Nustatymai</div>
          <div className="seg">
            <button className={tab === "general" ? "on" : ""} onClick={() => setTab("general")}>Bendra</button>
            <button className={tab === "formats" ? "on" : ""} onClick={() => setTab("formats")}>Fiziniai formatai</button>
            <button className={tab === "quality" ? "on" : ""} onClick={() => setTab("quality")}>Kokybės skalė</button>
          </div>
          <button className="btn btn-icon" onClick={() => setState({ settingsOpen: false })}>
            <X size={16} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-3">{tab === "general" ? <General /> : tab === "formats" ? <Formats /> : <Quality />}</div>
      </div>
    </div>
  );
}
