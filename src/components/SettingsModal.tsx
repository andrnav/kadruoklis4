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
      <Row label="Spaudos peržiūros plotas" hint="Standartizuotas virtualus plotas, pagal kurį vertinamas galutinio kadro detalumas.">
        <div className="flex items-center gap-2">
          <input
            className="field field-sm w-20"
            type="number"
            min={5}
            max={50}
            step={1}
            value={s.previewCm}
            onChange={(e) => setSettings({ previewCm: Math.max(5, Math.min(50, Number(e.target.value) || 15)) })}
          />
          <span className="t-muted text-sm">× {s.previewCm} cm</span>
        </div>
      </Row>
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
      <Row label="ZIP aplankų struktūra">
        <div className="seg">
          <button className={s.zipMode === "byFormat" ? "on" : ""} onClick={() => setSettings({ zipMode: "byFormat" })}>Skirstyti pagal formatus</button>
          <button className={s.zipMode === "flat" ? "on" : ""} onClick={() => setSettings({ zipMode: "flat" })}>Visos viename aplanke</button>
        </div>
      </Row>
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
  const upd = (i: number, patch: Partial<PhysFormat>) => set(formats.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= formats.length) return;
    const c = formats.slice();
    [c[i], c[j]] = [c[j], c[i]];
    set(c);
  };
  const num = (v: string) => Math.max(0.1, parseFloat(v.replace(",", ".")) || 0.1);
  return (
    <div>
      <div className="mb-2 flex gap-2">
        <button className="btn btn-primary" onClick={() => set([...formats, { id: "f" + Date.now(), name: "Naujas", w: 10, h: 15 }])}>
          <Plus size={14} /> Pridėti formatą
        </button>
        <button className="btn" onClick={() => confirm("Atstatyti numatytuosius formatus?") && set(DEFAULT_FORMATS)}>
          <RotateCcw size={14} /> Numatytieji
        </button>
      </div>
      <div className="t-muted mb-1 grid grid-cols-[1fr_90px_90px_96px] gap-2 px-1 text-xs font-bold">
        <span>Pavadinimas</span>
        <span>Plotis, cm</span>
        <span>Aukštis, cm</span>
        <span />
      </div>
      {formats.map((f, i) => (
        <div key={f.id} className="mb-1.5 grid grid-cols-[1fr_90px_90px_96px] items-center gap-2">
          <input className="field" value={f.name} onChange={(e) => upd(i, { name: e.target.value })} />
          <input className="field" defaultValue={String(f.w).replace(".", ",")} key={f.id + "w" + f.w} onBlur={(e) => upd(i, { w: num(e.target.value) })} />
          <input className="field" defaultValue={String(f.h).replace(".", ",")} key={f.id + "h" + f.h} onBlur={(e) => upd(i, { h: num(e.target.value) })} />
          <div className="flex gap-1">
            <button className="btn btn-sm btn-icon" onClick={() => move(i, -1)} disabled={i === 0} title="Aukštyn"><ArrowUp size={13} /></button>
            <button className="btn btn-sm btn-icon" onClick={() => move(i, 1)} disabled={i === formats.length - 1} title="Žemyn"><ArrowDown size={13} /></button>
            <button className="btn btn-sm btn-icon btn-danger" onClick={() => set(formats.filter((_, j) => j !== i))} title="Pašalinti"><Trash2 size={13} /></button>
          </div>
        </div>
      ))}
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
      <div className="bd bg-panel flex max-h-[88vh] w-[720px] max-w-[96vw] flex-col rounded-2xl shadow-2xl">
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
