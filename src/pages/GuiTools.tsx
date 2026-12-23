import { useEffect, useMemo, useRef, useState } from "react";
import { api, errText, fmtNumber, pickPng, type GuiReport } from "../api";
import { Icon } from "../components/Icon";
import { useStudio } from "../store";

function bytesToBase64(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + CHUNK)) as unknown as number[]);
  }
  return btoa(binary);
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function CheckerTab() {
  const { packDir } = useStudio();
  const [report, setReport] = useState<GuiReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [issuesOnly, setIssuesOnly] = useState(true);
  const loadedFor = useRef("");

  const scan = (dir: string) => {
    setLoading(true);
    setError(null);
    api
      .guiCheck(dir)
      .then((r) => setReport(r))
      .catch((e) => setError(errText(e)))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (packDir && loadedFor.current !== packDir) {
      loadedFor.current = packDir;
      setReport(null);
      scan(packDir);
    }
    if (!packDir) {
      loadedFor.current = "";
      setReport(null);
    }
  }, [packDir]);

  const rows = useMemo(() => {
    if (!report) return [];
    return issuesOnly ? report.rows.filter((r) => r.status !== "OK") : report.rows;
  }, [report, issuesOnly]);

  return (
    <>
      <div className="toolbar-row">
        <label className="checkbox">
          <input type="checkbox" checked={issuesOnly} onChange={(e) => setIssuesOnly(e.target.checked)} />
          <span>Show issues only</span>
        </label>
        <span className="spacer" />
        {report && (
          <div className="chip-row">
            <span className="chip chip-ok">OK {report.ok}</span>
            <span className="chip chip-err">Mismatch {report.mismatch}</span>
            <span className="chip chip-err">Broken {report.broken}</span>
            <span className="chip chip-muted">Custom {report.custom}</span>
          </div>
        )}
        <button className="btn btn-ghost btn-sm" onClick={() => packDir && scan(packDir)} disabled={loading || !packDir}>
          <Icon name="refresh" size={14} /> Rescan
        </button>
      </div>

      {error && (
        <div className="error-card card">
          <Icon name="alert" size={16} /> {error}
        </div>
      )}
      {report && !report.hasGui && (
        <div className="empty-inline">
          <Icon name="info" size={18} />
          <span>This pack has no assets/minecraft/textures/gui folder.</span>
        </div>
      )}
      {loading && (
        <div className="empty-inline">
          <span className="spinner" />
          <span>Scanning GUI images…</span>
        </div>
      )}
      {report && report.hasGui && (
        <div className="table-wrap table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th className="col-sm">Status</th>
                <th>GUI path</th>
                <th className="col-sm">Current</th>
                <th className="col-sm">Expected</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.rel}>
                  <td>
                    <span
                      className={`badge ${
                        r.status === "OK"
                          ? "badge-ok"
                          : r.status === "CUSTOM"
                            ? "badge-muted"
                            : "badge-err"
                      }`}
                    >
                      {r.status}
                    </span>
                  </td>
                  <td className="mono cell-path">{r.rel}</td>
                  <td className={r.status === "MISMATCH" || r.status === "BROKEN" ? "error-text" : ""}>{r.current}</td>
                  <td className="muted">{r.expected}</td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={4} className="muted center">
                    All {fmtNumber(report.ok)} GUI images match the vanilla 26.4.1 reference sizes.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

type SliceResult = { dir: string; count: number; tileW: number; tileH: number };

function SlicerTab() {
  const { confirm, addLog, setStatus, showToast, busy, run } = useStudio();
  const [imagePath, setImagePath] = useState("");
  const [preview, setPreview] = useState<string | null>(null);
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);
  const [cols, setCols] = useState(16);
  const [rows, setRows] = useState(16);
  const [result, setResult] = useState<SliceResult | null>(null);

  const openFile = async () => {
    const p = await pickPng("Select a GUI sheet PNG");
    if (!p) return;
    try {
      const d = await api.loadTexture(p);
      setImagePath(p);
      setPreview(`data:image/png;base64,${d.b64}`);
      setDims({ w: d.width, h: d.height });
      setResult(null);
      setStatus(`Opened ${p}`);
    } catch (e) {
      showToast(errText(e), "error");
    }
  };

  const slice = async () => {
    if (!imagePath || !preview || !dims) {
      showToast("Open a PNG sheet first", "error");
      return;
    }
    const c = Math.floor(cols);
    const r = Math.floor(rows);
    if (!Number.isFinite(c) || !Number.isFinite(r) || c < 1 || r < 1) {
      showToast("Columns and rows must be positive whole numbers", "error");
      return;
    }
    const tileW = Math.floor(dims.w / c);
    const tileH = Math.floor(dims.h / r);
    if (tileW < 1 || tileH < 1) {
      showToast("The grid is finer than the image — reduce columns or rows", "error");
      return;
    }
    if (dims.w % c !== 0 || dims.h % r !== 0) {
      const ok = await confirm({
        title: "Image size is not evenly divisible",
        message: `${dims.w}×${dims.h} does not divide evenly by ${c} columns × ${r} rows.\n\nContinue with rounded tile sizes (${tileW}×${tileH})?`,
        confirmLabel: "Slice anyway",
      });
      if (!ok) return;
    }
    const out = await run("Slicing GUI sheet…", async () => {
      const img = new Image();
      img.src = preview;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("Canvas is not available in this webview");
      ctx.drawImage(img, 0, 0);
      const base = imagePath.replace(/\.png$/i, "");
      const outDir = `${base}_slices`;
      const sep = imagePath.includes("\\") ? "\\" : "/";
      const normalizedDir = outDir.replace(/[\\/]+$/, "");
      let count = 0;
      for (let rr = 0; rr < r; rr++) {
        for (let cc = 0; cc < c; cc++) {
          const data = ctx.getImageData(cc * tileW, rr * tileH, tileW, tileH).data;
          const b64 = bytesToBase64(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
          const tilePath = `${normalizedDir}${sep}r${pad2(rr)}_c${pad2(cc)}.png`;
          await api.savePngRgba(tilePath, tileW, tileH, b64);
          count++;
        }
      }
      return { dir: normalizedDir, count, tileW, tileH } satisfies SliceResult;
    });
    if (out) {
      setResult(out);
      addLog(`Sliced ${out.count} tiles (${out.tileW}×${out.tileH}) → ${out.dir}`, "ok");
      setStatus(`Sliced into ${out.count} tiles`);
      showToast(`Saved ${out.count} tiles`, "ok");
      api.openPath(out.dir).catch(() => undefined);
    }
  };

  return (
    <>
      <div className="toolbar-row">
        <button className="btn btn-primary btn-sm" onClick={() => void openFile()}>
          <Icon name="folder" size={14} /> Open PNG
        </button>
        <span className="muted small ellipsis grow" title={imagePath}>{imagePath || "No image selected"}</span>
        <label className="field field-inline">
          <span className="field-label">Columns</span>
          <input type="number" min={1} max={256} value={cols} onChange={(e) => setCols(Number(e.target.value))} />
        </label>
        <label className="field field-inline">
          <span className="field-label">Rows</span>
          <input type="number" min={1} max={256} value={rows} onChange={(e) => setRows(Number(e.target.value))} />
        </label>
        <button className="btn btn-primary btn-sm" onClick={() => void slice()} disabled={!imagePath || busy}>
          <Icon name="sliders" size={14} /> Slice
        </button>
      </div>

      <p className="muted small slicer-hint">
        Tiles are exported as r00_c00.png, r00_c01.png … into a <span className="mono">_slices</span> folder next to the sheet.
        {dims && <> · Image: {dims.w}×{dims.h} · Tile: {Math.floor(dims.w / Math.max(1, cols))}×{Math.floor(dims.h / Math.max(1, rows))}</>}
      </p>

      {preview ? (
        <div className="slicer-stage">
          <div className="slicer-canvas">
            <img src={preview} alt="GUI sheet preview" className="pixelated" />
            <div
              className="slicer-grid"
              style={{
                backgroundImage:
                  "linear-gradient(to right, rgba(91,140,255,.55) 1px, transparent 1px), linear-gradient(to bottom, rgba(91,140,255,.55) 1px, transparent 1px)",
                backgroundSize: `${100 / Math.max(1, cols)}% ${100 / Math.max(1, rows)}%`,
              }}
            />
          </div>
        </div>
      ) : (
        <div className="empty-inline grow-center">
          <Icon name="layout" size={22} />
          <span>Open a GUI sheet PNG to preview it and slice it into tiles.</span>
        </div>
      )}

      {result && (
        <div className="result-block">
          <div className="result-line">
            <Icon name="check" size={15} />
            <span>
              Saved <strong>{result.count}</strong> tiles ({result.tileW}×{result.tileH}) to
            </span>
            <span className="mono grow ellipsis" title={result.dir}>{result.dir}</span>
            <button className="btn btn-ghost btn-sm" onClick={() => api.openPath(result.dir).catch(() => undefined)}>
              <Icon name="external" size={14} /> Open folder
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export default function GuiTools() {
  const { packDir, selectPack } = useStudio();
  const [tab, setTab] = useState<"checker" | "slicer">("checker");

  if (!packDir) {
    return (
      <div className="page">
        <div className="card hero-empty">
          <div className="hero-glyph">
            <Icon name="layout" size={40} />
          </div>
          <h2>GUI checker &amp; slicer</h2>
          <p>Select a pack to compare GUI sheets with vanilla 26.4.1 sizes, or open any PNG to slice it into tiles.</p>
          <button className="btn btn-primary btn-lg" onClick={() => void selectPack()}>
            <Icon name="folder" size={18} /> Select pack folder
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="card">
        <div className="tabs">
          <button className={`tab ${tab === "checker" ? "active" : ""}`} onClick={() => setTab("checker")}>
            <Icon name="shield" size={15} /> GUI Checker
          </button>
          <button className={`tab ${tab === "slicer" ? "active" : ""}`} onClick={() => setTab("slicer")}>
            <Icon name="sliders" size={15} /> GUI Sheet Slicer
          </button>
        </div>
        {tab === "checker" ? <CheckerTab /> : <SlicerTab />}
      </div>
    </div>
  );
}
