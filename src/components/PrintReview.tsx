import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Printer, X, Download } from "lucide-react";
import { setSettings, setState, useStore, type State } from "../store";
import { listChannels, type Machine } from "../lib/noritsu";
import { dimensions, initialLine, optionsFor, printFolder, selectedChannel, type Line } from "../lib/printOrder";
import { effectiveCm } from "../lib/geometry";
import { exportReviewed } from "../lib/exporter";
import { CropCanvas } from "./CropCanvas";

const close = () => setState({ review: null });
const papers = ["M", "S", "G"] as const;
const paperLabels: Record<string, string> = { M: "Matinis", S: "Silkas", G: "Blizgus" };
const paperStyles: Record<string, CSSProperties> = {
  M: { background: "#3478d4", borderColor: "#3478d4", color: "#fff" },
  S: { background: "#d978a5", borderColor: "#d978a5", color: "#fff" },
  G: { background: "#69a985", borderColor: "#69a985", color: "#fff" },
};
const fitLabel = (fit: string) => fit === "Cut" ? "Kadruoti" : fit === "Overall" ? "Įtalpinti" : fit === "Real Size" ? "Real Size" : fit;

const validQty = (l: Line) => /^[1-9]\d{0,2}$/.test(l.qty);
function Review({ review }: { review: NonNullable<State["review"]> }) {
  const machine = useStore((s) => s.settings.machine);
  const physicalFormats = useStore((s) => s.settings.formats.filter((f) => (f.group ?? "Noritsu") === "Noritsu"));
  const channels = useMemo(() => listChannels(machine), [machine]);
  // Formatų pasirinkimai imami iš Kadruoklio fizinių formatų nustatymų.
  // Kanalų vardai gali skirtis orientacija (pvz. 13x10 RS ir 10x13 formatas),
  // todėl pirmiausia sulyginame matmenų poras, o ne vien tekstinius pavadinimus.
  const formats = useMemo(() => physicalFormats.map((f) => {
    const target = [Math.min(f.w, f.h) * 10, Math.max(f.w, f.h) * 10];
    const normalizedName = f.name.toUpperCase().replace(/\s/g, "").replace("×", "X");
    const channel = channels.find((c) => {
      const mm = dimensions(c);
      return mm.every((n, i) => Math.abs(n - target[i]) <= 1.5);
    }) ?? channels.find((c) => ["A3", "A4"].includes(normalizedName) && c.format === normalizedName) ?? channels.find((c) => {
      const nums = c.format.match(/\d+(?:\.\d+)?/g)?.map(Number);
      return !!nums && nums.length === 2 &&
        Math.abs(Math.min(...nums) - target[0]) <= 1.5 &&
        Math.abs(Math.max(...nums) - target[1]) <= 1.5;
    });
    return { name: f.name, w: f.w, h: f.h, channelFormat: channel?.format ?? f.name.toUpperCase().replace("×", "X") };
  }), [physicalFormats, channels]);
  const [lines, setLines] = useState(() => review.photos.map((p) => initialLine(p, channels)));
  const [page, setPage] = useState(0);
  const [only, setOnly] = useState(false);
  const [confirmNoMrk, setConfirmNoMrk] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const patch = (i: number, values: Partial<Line>) =>
    setLines((prev) => prev.map((l, j) => (i === j ? { ...l, ...values } : l)));
  const rows = lines.map((l, i) => {
    const c = selectedChannel(l, channels);
    const skip = l.large || l.real || l.format === "jpg" || l.photo.mode === "free" || l.photo.mode === "edge";
    const noritsuMode = l.photo.mode === "crop" || l.photo.mode === "fit";
    const missingNoritsuSetup = noritsuMode && !skip && !c;
    return { l, i, c, skip, missingNoritsuSetup, bad: !validQty(l) || missingNoritsuSetup };
  });
  const errors = rows.filter((r) => r.bad);
  const invalidQty = rows.some((r) => !validQty(r.l));
  const incompleteNoritsu = rows.filter((r) => r.missingNoritsuSetup);
  const visible = only ? errors : rows;
  const pages = Math.max(1, Math.ceil(visible.length / 40));
  const current = Math.min(page, pages - 1);
  const count = lines.reduce((n, l) => n + (validQty(l) ? Number(l.qty) : 0), 0);
  const folders = new Set(rows.flatMap((r) => (r.c ? [r.c.channel] : [])));
  const apply = (values: Partial<Line>) =>
    setLines((prev) => prev.map((l) => (l.large || l.real || l.format === "jpg" || l.photo.mode === "free" || l.photo.mode === "edge" ? l : { ...l, ...values })));
  useEffect(() => {
    scroller.current?.scrollTo(0, 0);
  }, [current, only]);
  return (
    <dialog ref={dialog} onCancel={close} aria-label="Spaudos užsakymas" className="print-review">
      <div className="relative flex h-full flex-col">
        <header className="bd-b flex items-center gap-3 px-5 py-4">
          <Printer size={23} style={{ color: "var(--accent)" }} />
          <div className="flex-1">
            <h2 className="text-lg font-bold">Spaudos užsakymas</h2>
            <div className="t-muted">Patikrinkite formatus ir kopijas prieš eksportuodami ZIP.</div>
          </div>
          <button className="btn btn-icon" aria-label="Uždaryti" onClick={close}>
            <X size={16} />
          </button>
        </header>
        <div className="flex flex-wrap items-center gap-2 px-5 py-3">
          <b>Visoms „Noritsu“ nuotraukoms</b>
          {papers.map((p) => (
            <button className="btn" key={p} style={paperStyles[p]} onClick={() => apply({ paper: p })}>
              {paperLabels[p]}
            </button>
          ))}
          <select
            className="field"
            aria-label="Bendras formatas"
            value=""
            onChange={(e) => {
              if (!e.target.value) return;
              const selectedFormat = formats.find((f) => f.channelFormat === e.target.value);
              apply({
                format: e.target.value,
                large: !!selectedFormat && Math.min(selectedFormat.w, selectedFormat.h) > 30.5,
              });
            }}
          >
            <option value="">Keisti visų formatą…</option>
            {formats.map((f) => (
              <option key={`${f.name}-${f.w}-${f.h}`} value={f.channelFormat}>{f.name}</option>
            ))}
          </select>
          <label className="ml-auto flex items-center gap-2">
            <input
              type="checkbox"
              checked={only}
              onChange={(e) => {
                setOnly(e.target.checked);
                setPage(0);
              }}
            />
            Tik nebaigtos ({errors.length})
          </label>
        </div>
        <div ref={scroller} className="min-h-0 flex-1 overflow-auto">
          <table>
            <thead>
              <tr>
                {["Nuotrauka", "Paviršius", "Spaudos formatas", "Režimas", "Kopijos", "Aplankas / kanalas"].map((t) => (
                  <th key={t}>{t}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.slice(current * 40, current * 40 + 40).map(({ i, l, c, skip, bad }) => {
                const p = l.photo,
                  opts = optionsFor(l, channels),
                  cm = effectiveCm(p);
                const changed =
                  c &&
                  (!cm ||
                    dimensions(c).some((n, j) => Math.abs(n - [Math.min(...cm), Math.max(...cm)][j] * 10) > 0.01));
                const fmt = formats.find((f) => f.channelFormat === l.format);
                return (
                  <tr key={p.id} className={bad ? "incomplete" : ""}>
                    <td>
                      <div className="flex items-center gap-3">
                        <div className="bg-stage relative h-11 w-14 shrink-0 overflow-hidden rounded">
                          <CropCanvas photo={p} interactive={false} frame={false} />
                        </div>
                        <div>
                          <div className="max-w-48 truncate font-semibold" title={p.name}>
                            {p.name}
                          </div>
                          <small>
                            {cm ? cm.map((n) => Number(n.toFixed(2))).join(" × ") + " cm" : "Laisvas kadras"}
                          </small>
                        </div>
                      </div>
                    </td>
                    <td>
                      {skip ? (
                        "—"
                      ) : (
                        <select
                          className="field"
                          aria-label="Paviršius"
                          value={l.paper}
                          onChange={(e) => patch(i, { paper: e.target.value })}
                        >
                          <option value="">Pasirinkti</option>
                          {papers.map((k) => (
                            <option key={k} value={k}>{paperLabels[k]}</option>
                          ))}
                        </select>
                      )}
                    </td>
                    <td>
                      {l.large ? (
                        <b>Mimaki</b>
                      ) : l.real ? (
                        <b>Real Size</b>
                      ) : l.photo.mode === "free" ? (
                        <b>Laisvas</b>
                      ) : l.photo.mode === "edge" ? (
                        <b>Pagal kraštinę</b>
                      ) : (
                        <select
                          className="field"
                          aria-label="Spaudos formatas"
                          value={l.format}
                          onChange={(e) => {
                            const selectedFormat = formats.find((f) => f.channelFormat === e.target.value);
                            patch(i, {
                              format: e.target.value,
                              large: !!selectedFormat && Math.min(selectedFormat.w, selectedFormat.h) > 30.5,
                            });
                          }}
                        >
                          <option value="">Be formato</option>
                          {formats.map((f) => (
                            <option
                              value={f.channelFormat}
                              key={`${f.name}-${f.w}-${f.h}`}
                              disabled={
                                !!l.paper && !channels.some((x) => x.format === f.channelFormat && x.paper === l.paper)
                              }
                            >
                              {f.name}
                            </option>
                          ))}
                          <option value="jpg">Tik JPG be MRK</option>
                        </select>
                      )}
                      {changed && (
                        <small className="block notice">{cm ? "Kitas spaudos dydis" : "Priskirta ranka"}</small>
                      )}
                    </td>
                    <td>
                      {skip ? (
                        "—"
                      ) : opts.length > 1 ? (
                        <select
                          className="field"
                          aria-label="Režimas"
                          value={c?.fit ?? ""}
                          onChange={(e) => patch(i, { fit: e.target.value, real: e.target.value === "Real Size" })}
                        >
                          <option disabled value="">
                            Pasirinkti
                          </option>
                          {opts.map((o) => (
                            <option key={o.channel} value={o.fit}>{fitLabel(o.fit)}</option>
                          ))}
                        </select>
                      ) : (
                        (c ? fitLabel(c.fit) : "—")
                      )}
                    </td>
                    <td>
                      <input
                        aria-label="Kopijos"
                        className="field w-18"
                        type="number"
                        min={1}
                        max={999}
                        value={l.qty}
                        onChange={(e) => patch(i, { qty: e.target.value })}
                      />
                    </td>
                    <td>
                      {c ? (
                        <>
                          <b>{printFolder(c)}</b>
                          <small className="block">PCH {c.channel}</small>
                        </>
                      ) : skip ? (
                        <>
                          <b>{l.large ? "Mimaki" : l.real ? "RS · be MRK" : l.photo.mode === "free" ? "Laisvas" : l.photo.mode === "edge" ? "Pagal kraštinę" : "JPG"}</b>
                          <small className="block">Be MRK</small>
                        </>
                      ) : (
                        <span className="notice">
                          {!fmt
                            ? "Be formato"
                            : !l.paper
                              ? "Trūksta paviršiaus"
                              : opts.length
                                ? "Pasirinkite režimą"
                                : "Nėra kanalo"}
                        </span>
                      )}
                      {!validQty(l) && <small className="block notice">Įveskite 1–999</small>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!visible.length && <p className="p-6 text-center">Visos eilutės užpildytos.</p>}
        </div>
        <div className="bd-t flex flex-wrap items-center gap-2 px-5 py-2">
          <small className="flex-1">
            „Real Size“ nuotraukos eksportuojamos atskirame RS aplanke be MRK, rankinei gamybai. Virš 30,5 cm trumpąja
            kraštine – pagrindiniame aplanke, su formato žyma failo pavadinime.
          </small>
          {pages > 1 && (
            <>
              <button className="btn" disabled={!current} onClick={() => setPage(current - 1)}>
                ‹
              </button>
              {current + 1} / {pages}
              <button className="btn" disabled={current === pages - 1} onClick={() => setPage(current + 1)}>
                ›
              </button>
            </>
          )}
        </div>
        <footer className="bd-t flex flex-wrap items-center gap-3 px-5 py-4">
          <div className="flex-1 font-semibold">
            Failai {lines.length} · Kopijos {count} · MRK {folders.size}
            {errors.length > 0 && <div className="notice">Reikia patikrinti {errors.length} eil.</div>}
          </div>
          <button className="btn" onClick={close}>
            Atšaukti
          </button>
          <button
            className="btn btn-zip"
            disabled={invalidQty}
            onClick={() => incompleteNoritsu.length ? setConfirmNoMrk(true) : exportReviewed(review.label, lines, machine)}
          >
            <Download size={16} /> Eksportuoti ZIP
          </button>
        </footer>
        {confirmNoMrk && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/70 p-4">
            <div className="w-full max-w-lg rounded-2xl border border-[var(--border)] bg-[var(--panel)] p-5 shadow-2xl">
              <h3 className="text-lg font-bold">Trūksta Noritsu nustatymų</h3>
              <p className="mt-2 text-sm t-muted">
                {incompleteNoritsu.length} nuotraukoms, kurių režimas „Kadruoti“ arba „Įtalpinti“, neparinktas paviršius,
                formatas arba tinkamas kanalas. Šie failai bus eksportuoti be autprint.mrk informacijos.
              </p>
              <div className="mt-4 flex flex-wrap justify-end gap-2">
                <button
                  className="btn"
                  style={{ background: "#16834a", borderColor: "#16834a", color: "white" }}
                  onClick={() => setConfirmNoMrk(false)}
                >
                  Grįžti
                </button>
                <button
                  className="btn"
                  style={{ background: "#b42318", borderColor: "#b42318", color: "white" }}
                  onClick={() => {
                    setConfirmNoMrk(false);
                    exportReviewed(review.label, lines, machine);
                  }}
                >
                  Eksportuoti be MRK
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </dialog>
  );
}
export function PrintReview() {
  const review = useStore((s) => s.review);
  return review ? <Review review={review} /> : null;
}
