import { useEffect, useMemo, useRef, useState } from "react";
import { api, baseName, errText, fmtBytes, fmtNumber, type ResizeResult, type TextureEntry } from "../api";
import { Icon } from "../components/Icon";
import { useStudio } from "../store";

const PAGE_SIZE = 120;

function TexThumb({
  entry,
  selected,
  onSelect,
}: {
  entry: TextureEntry;
  selected: boolean;
  onSelect: () => void;
}) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    setSrc(null);
    setFailed(false);
    api
      .loadTexture(entry.path)
      .then((d) => {
        if (alive) setSrc(`data:image/png;base64,${d.b64}`);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [entry.path]);

  return (
    <button className={`tex-thumb ${selected ? "selected" : ""}`} onClick={onSelect} title={entry.rel}>
      <span className="tex-img">
        {src ? (
          <img src={src} alt="" draggable={false} />
        ) : failed || entry.width === null ? (
          <Icon name="alert" size={18} />
        ) : (
          <span className="tex-skeleton" />
        )}
      </span>
      <span className="tex-name">{entry.rel.split("/").pop()}</span>
      <span className="tex-dims">{entry.width ? `${entry.width}×${entry.height}` : "unreadable"}</span>
    </button>
  );
}

export default function Textures() {
  const { packDir, confirm, run, addLog, setStatus, showToast, selectPack, busy, navigate, setPendingTexture } = useStudio();
  const [entries, setEntries] = useState<TextureEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [selected, setSelected] = useState<TextureEntry | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [fromRes, setFromRes] = useState(16);
  const [toRes, setToRes] = useState(64);
  const [resizeResult, setResizeResult] = useState<ResizeResult | null>(null);
  const [lastSingle, setLastSingle] = useState<string | null>(null);
  const loadedFor = useRef("");

  const load = (dir: string) => {
    setLoading(true);
    setError(null);
    loadedFor.current = dir;
    api
      .listTextures(dir)
      .then((list) => {
        setEntries(list);
        setSelected((prev) => (prev ? list.find((e) => e.rel === prev.rel) ?? null : null));
      })
      .catch((e) => setError(errText(e)))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (packDir && loadedFor.current !== packDir) {
      setEntries([]);
      setSelected(null);
      setPreview(null);
      setResizeResult(null);
      setLastSingle(null);
      load(packDir);
    }
    if (!packDir) {
      setEntries([]);
      setSelected(null);
      loadedFor.current = "";
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [packDir]);

  useEffect(() => {
    if (!selected) {
      setPreview(null);
      return;
    }
    let alive = true;
    api
      .loadTexture(selected.path)
      .then((d) => {
        if (alive) setPreview(`data:image/png;base64,${d.b64}`);
      })
      .catch(() => {
        if (alive) setPreview(null);
      });
    return () => {
      alive = false;
    };
  }, [selected]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((e) => e.rel.toLowerCase().includes(q));
  }, [entries, query]);

  useEffect(() => setLimit(PAGE_SIZE), [query]);

  const visible = filtered.slice(0, limit);

  const handleResizeSelected = async () => {
    if (!packDir || !selected) return;
    const res = await run("Resizing texture…", async () => {
      const out = await api.resizeSelected(packDir, selected.rel, fromRes, toRes);
      addLog(`Resized ${selected.rel} (${fromRes} → ${toRes}) → ${out}`, "ok");
      return out;
    });
    if (res) {
      setLastSingle(res);
      setStatus(`Resized to ${baseName(res)}`);
      showToast("Texture resized", "ok");
    }
  };

  const handleResizeAll = async () => {
    if (!packDir) return;
    const ok = await confirm({
      title: "Resize all PNGs",
      message: `Resize every texture in the pack by a factor of ${toRes}/${fromRes}?\n\nOutput goes to a new folder next to the pack (nothing in the current pack is changed). GUI, font and pack.png files are copied unchanged.`,
      confirmLabel: "Resize pack",
    });
    if (!ok) return;
    const res = await run("Resizing pack textures…", async () => {
      const r = await api.resizeAllPack(packDir, fromRes, toRes);
      addLog(
        `Resized ${r.resized} PNGs (${r.protectedCount} protected files kept, ${r.copied} other files copied${r.failed ? `, ${r.failed} failed` : ""}) → ${r.outDir}`,
        r.failed ? "warn" : "ok",
      );
      return r;
    });
    if (res) {
      setResizeResult(res);
      setStatus(`Resized pack written to ${baseName(res.outDir)}`);
      showToast(`Resized ${res.resized} textures`, "ok");
    }
  };

  if (!packDir) {
    return (
      <div className="page">
        <div className="card hero-empty">
          <div className="hero-glyph">
            <Icon name="image" size={40} />
          </div>
          <h2>Texture browser</h2>
          <p>Select a resource pack to browse, preview and resize its textures.</p>
          <button className="btn btn-primary btn-lg" onClick={() => void selectPack()}>
            <Icon name="folder" size={18} /> Select pack folder
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="card texture-toolbar">
        <div className="search-field grow">
          <Icon name="search" size={16} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search textures by path or name…"
            spellCheck={false}
          />
        </div>
        <span className="muted small">
          {loading ? "Scanning pack…" : `${fmtNumber(filtered.length)} of ${fmtNumber(entries.length)} PNGs`}
        </span>
        <button className="btn btn-ghost btn-sm" onClick={() => load(packDir)} disabled={loading}>
          <Icon name="refresh" size={14} /> Refresh
        </button>
      </div>

      {error && (
        <div className="card error-card">
          <Icon name="alert" size={16} /> {error}
        </div>
      )}

      <div className="texture-layout">
        <div className="card texture-grid-card">
          {!loading && filtered.length === 0 ? (
            <div className="empty-inline">
              <Icon name="image" size={18} />
              <span>{entries.length === 0 ? "No PNG textures found in this pack." : "No textures match your search."}</span>
            </div>
          ) : (
            <>
              <div className="texture-grid">
                {visible.map((e) => (
                  <TexThumb key={e.rel} entry={e} selected={selected?.rel === e.rel} onSelect={() => setSelected(e)} />
                ))}
              </div>
              {filtered.length > limit && (
                <div className="load-more">
                  <button className="btn btn-ghost" onClick={() => setLimit((l) => l + PAGE_SIZE)}>
                    Show {Math.min(PAGE_SIZE, filtered.length - limit)} more
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        <div className="texture-side">
          <div className="card preview-card">
            <div className="card-head">
              <div>
                <h3>Preview</h3>
              </div>
            </div>
            {selected ? (
              <>
                <div className="preview-stage">
                  {preview ? (
                    <img src={preview} alt={selected.rel} className="pixelated" />
                  ) : (
                    <span className="muted small">Could not render this texture.</span>
                  )}
                </div>
                <div className="preview-meta">
                  <div className="mono preview-path" title={selected.rel}>{selected.rel}</div>
                  <div className="preview-facts">
                    <span className="badge badge-muted">
                      {selected.width ? `${selected.width} × ${selected.height}` : "unreadable"}
                    </span>
                    <span className="badge badge-muted">{fmtBytes(selected.size)}</span>
                  </div>
                </div>
                <div className="preview-actions">
                  <button className="btn btn-ghost btn-sm" onClick={() => api.openPath(selected.path, true).catch((e) => showToast(String(e), "error"))}>
                    <Icon name="external" size={14} /> Reveal file
                  </button>
                  <button className="btn btn-ghost btn-sm" onClick={() => api.openFile(selected.path).catch((e) => showToast(errText(e), "error"))}>
                    <Icon name="image" size={14} /> Open
                  </button>
                  <button
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      setPendingTexture(selected.rel);
                      navigate("editor");
                    }}
                    title="Open this texture in the Texture Editor"
                  >
                    <Icon name="pencil" size={14} /> Paint in editor
                  </button>
                </div>
              </>
            ) : (
              <div className="empty-inline">
                <Icon name="image" size={18} />
                <span>Select a texture to preview it.</span>
              </div>
            )}
          </div>

          <div className="card resize-card">
            <div className="card-head">
              <div>
                <h3>Resize</h3>
                <p className="muted small">Nearest-neighbour scaling keeps the pixel art crisp.</p>
              </div>
            </div>
            <div className="resize-row">
              <label className="field">
                <span className="field-label">From</span>
                <select value={fromRes} onChange={(e) => setFromRes(Number(e.target.value))}>
                  {[8, 16, 32, 64, 128, 256, 512].map((n) => (
                    <option key={n} value={n}>{n}×</option>
                  ))}
                </select>
              </label>
              <span className="resize-arrow">→</span>
              <label className="field">
                <span className="field-label">To</span>
                <select value={toRes} onChange={(e) => setToRes(Number(e.target.value))}>
                  {[8, 16, 32, 64, 128, 256, 512, 1024].map((n) => (
                    <option key={n} value={n}>{n}×</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="resize-actions">
              <button className="btn btn-ghost btn-sm" onClick={() => void handleResizeSelected()} disabled={!selected || busy || selected.width === null}>
                <Icon name="image" size={14} /> Resize selected
              </button>
              <button className="btn btn-primary btn-sm" onClick={() => void handleResizeAll()} disabled={busy || entries.length === 0}>
                <Icon name="sliders" size={14} /> Resize all PNGs
              </button>
            </div>
            {lastSingle && (
              <div className="result-line small">
                <Icon name="check" size={14} />
                <span className="mono grow ellipsis" title={lastSingle}>{lastSingle}</span>
                <button className="btn btn-ghost btn-sm" onClick={() => api.openPath(lastSingle, true).catch(() => undefined)}>Reveal</button>
              </div>
            )}
            {resizeResult && (
              <div className="resize-result">
                <div className="result-line small">
                  <Icon name="check" size={14} />
                  <span>
                    <strong>{resizeResult.resized}</strong> resized · <strong>{resizeResult.protectedCount}</strong> protected kept
                    {resizeResult.failed > 0 ? <> · <strong>{resizeResult.failed}</strong> failed</> : null}
                  </span>
                </div>
                <div className="mono small ellipsis" title={resizeResult.outDir}>{resizeResult.outDir}</div>
                <div className="result-line small">
                  <button className="btn btn-ghost btn-sm" onClick={() => api.openPath(resizeResult.outDir).catch(() => undefined)}>
                    <Icon name="external" size={14} /> Open resized pack
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
