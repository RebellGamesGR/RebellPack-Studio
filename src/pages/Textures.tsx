import { useEffect, useMemo, useRef, useState } from "react";
import { api, baseName, errText, fmtBytes, fmtNumber, pickPng, pickSavePath, type ResizeResult, type TextureEntry } from "../api";
import { ContextMenuView, copyText, useContextMenu, type MenuItem } from "../components/ContextMenu";
import { Icon } from "../components/Icon";
import { Modal } from "../components/Modal";
import { TEXTURE_CATS, textureCategory } from "../lib/categories";
import { useStudio } from "../store";

const PAGE_SIZE = 120;

function TexThumb({
  entry,
  selected,
  picked,
  onSelect,
  onContext,
}: {
  entry: TextureEntry;
  selected: boolean;
  picked?: boolean;
  onSelect: (e: React.MouseEvent) => void;
  onContext?: (e: React.MouseEvent) => void;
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
    <button
      className={`tex-thumb ${selected ? "selected" : ""} ${picked ? "picked" : ""}`}
      onClick={onSelect}
      onContextMenu={onContext}
      title={`${entry.rel} · Ctrl-click to select for ZIP export`}
    >
      {picked && <span className="tex-pick-badge">✓</span>}
      <span className="tex-img">
        {src ? (
          <img src={src} alt="" draggable={false} />
        ) : failed || entry.width === null ? (
          <Icon name="alert" size={18} />
        ) : (
          <span className="tex-skeleton" />
        )}
      </span>
      {entry.anim && <span className="tex-anim-badge" title="Animated / has a .mcmeta sidecar">anim</span>}
      <span className="tex-name">{entry.rel.split("/").pop()}</span>
      <span className="tex-dims">{entry.width ? `${entry.width}×${entry.height}` : "unreadable"}</span>
    </button>
  );
}

const NEW_SIZES = [16, 32, 64, 128, 256];
type CreateMode = { mode: "new" } | { mode: "import"; source: string };

/** "New texture…" / "Import image…" dialog: pick folder + filename, size and template. */
function TextureCreateModal({
  packDir,
  initial,
  dirs,
  onClose,
  onCreated,
}: {
  packDir: string;
  initial: CreateMode;
  dirs: string[];
  onClose: () => void;
  onCreated: (rel: string) => void;
}) {
  const { busy, addLog, showToast } = useStudio();
  const isImport = initial.mode === "import";
  const [folder, setFolder] = useState("assets/minecraft/textures/block");
  const [filename, setFilename] = useState(isImport ? baseName(initial.source) : "new_texture");
  const [size, setSize] = useState(16);
  const [template, setTemplate] = useState<"transparent" | "white" | "checker">("transparent");
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);

  const cleanFile = filename.trim().replace(/\\/g, "/").replace(/^\/+/, "");
  const withExt = cleanFile.toLowerCase().endsWith(".png") ? cleanFile : cleanFile ? `${cleanFile}.png` : "";
  const rel = `${folder.trim().replace(/[\\/]+$/, "").replace(/\\/g, "/")}/${withExt}`;
  const valid = folder.trim().length > 0 && withExt.length > 0;

  const submit = async () => {
    if (!valid || working) return;
    setWorking(true);
    setError(null);
    try {
      if (isImport) {
        await api.importTexture(packDir, initial.source, rel);
        addLog(`Imported ${rel}`, "ok");
      } else {
        await api.createTexture(packDir, rel, size, size, template);
        addLog(`Created ${rel} (${size}×${size}, ${template})`, "ok");
      }
      showToast(isImport ? "Texture imported" : "Texture created", "ok");
      onCreated(rel);
    } catch (e) {
      setError(errText(e));
    } finally {
      setWorking(false);
    }
  };

  return (
    <Modal
      title={isImport ? "Import image as texture" : "New texture"}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost intent-close" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" onClick={() => void submit()} disabled={!valid || working || busy}>
            <Icon name="check" size={15} /> {isImport ? "Import & open in editor" : "Create & open in editor"}
          </button>
        </>
      }
    >
      <div className="form-grid">
        {isImport && (
          <div className="field">
            <span className="field-label">Source image</span>
            <div className="field-value mono small" title={initial.source}>
              {initial.source}
            </div>
          </div>
        )}
        <label className="field">
          <span className="field-label">Destination folder (inside the pack)</span>
          <input value={folder} onChange={(e) => setFolder(e.target.value)} list="tex-create-dirs" spellCheck={false} />
          <datalist id="tex-create-dirs">
            {dirs.map((d) => (
              <option key={d} value={d} />
            ))}
          </datalist>
        </label>
        <label className="field">
          <span className="field-label">File name</span>
          <input
            value={filename}
            onChange={(e) => setFilename(e.target.value)}
            placeholder="my_texture.png"
            spellCheck={false}
            onKeyDown={(e) => {
              if (e.key === "Enter") void submit();
            }}
          />
        </label>
        {!isImport && (
          <>
            <div className="field">
              <span className="field-label">Size</span>
              <div className="res-chips">
                {NEW_SIZES.map((sz) => (
                  <button key={sz} className={`res-chip ${size === sz ? "active" : ""}`} onClick={() => setSize(sz)}>
                    {sz}×{sz}
                  </button>
                ))}
              </div>
            </div>
            <div className="field">
              <span className="field-label">Starting fill</span>
              <div className="res-chips">
                {(["transparent", "white", "checker"] as const).map((tpl) => (
                  <button key={tpl} className={`res-chip ${template === tpl ? "active" : ""}`} onClick={() => setTemplate(tpl)}>
                    {tpl === "transparent" ? "Transparent" : tpl === "white" ? "White" : "Checker"}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
      {error && <div className="error-card">{error}</div>}
      <div className="template-preview muted">
        <Icon name="image" size={15} />
        <span>
          Will create: <span className="mono">{rel || "…"}</span>
          {isImport ? " — re-encoded as a clean RGBA PNG." : ` — ${size}×${size} ${template}.`}
        </span>
      </div>
    </Modal>
  );
}

export default function Textures() {
  const { packDir, confirm, run, addLog, setStatus, showToast, selectPack, busy, navigate, setPendingTexture, refreshSummary } = useStudio();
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
  const [cat, setCat] = useState("all");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [createMode, setCreateMode] = useState<CreateMode | null>(null);
  const { menu, open: openMenu, close: closeMenu } = useContextMenu();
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
      setPicked(new Set());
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

  const catCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of entries) {
      const c = textureCategory(e.rel);
      m.set(c, (m.get(c) ?? 0) + 1);
    }
    return m;
  }, [entries]);

  const inCat = useMemo(() => (cat === "all" ? entries : entries.filter((e) => textureCategory(e.rel) === cat)), [entries, cat]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return inCat;
    return inCat.filter((e) => e.rel.toLowerCase().includes(q));
  }, [inCat, query]);

  const dirs = useMemo(() => {
    const set = new Set<string>();
    for (const e of entries) {
      const i = e.rel.lastIndexOf("/");
      if (i > 0) set.add(e.rel.slice(0, i));
    }
    return Array.from(set).sort();
  }, [entries]);

  useEffect(() => setLimit(PAGE_SIZE), [query, cat]);

  const visible = filtered.slice(0, limit);

  const handleCreated = (rel: string) => {
    setCreateMode(null);
    if (packDir) load(packDir);
    refreshSummary();
    setPendingTexture(rel);
    navigate("editor");
  };

  const togglePick = (rel: string) => {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(rel)) next.delete(rel);
      else next.add(rel);
      return next;
    });
  };

  const exportPicked = async () => {
    if (!packDir) return;
    const rels = entries.filter((e) => picked.has(e.rel)).map((e) => e.rel);
    if (rels.length === 0) return;
    const dest = await pickSavePath("Export selected textures as ZIP", "textures-export.zip", "zip");
    if (!dest) return;
    try {
      const r = await api.exportZip(packDir, rels, dest);
      addLog(`Exported ${r.files} file(s) → ${dest}${r.skipped.length ? ` (${r.skipped.length} skipped)` : ""}`, "ok");
      showToast(`Exported ${r.files} file(s) as ZIP`, "ok");
      setStatus(`Exported ${r.files} file(s) → ${dest}`);
      api.openPath(dest, true).catch(() => undefined);
    } catch (e) {
      showToast(errText(e), "error");
    }
  };

  const handleExportCopy = async (entry: TextureEntry) => {
    const dest = await pickSavePath("Export a copy of this texture", baseName(entry.path), "png");
    if (!dest) return;
    try {
      await api.copyFile(entry.path, dest);
      addLog(`Exported copy → ${dest}`, "ok");
      showToast("Texture exported", "ok");
    } catch (e) {
      showToast(errText(e), "error");
    }
  };

  const handleDelete = async (entry: TextureEntry) => {
    if (!packDir) return;
    const ok = await confirm({
      title: "Delete texture?",
      message: `Delete ${entry.rel} from the pack?\n\nA matching .mcmeta animation file is removed too. This cannot be undone.`,
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    try {
      await api.deletePackFile(packDir, entry.rel);
      addLog(`Deleted ${entry.rel}`, "warn");
      showToast("Texture deleted", "ok");
      setSelected(null);
      load(packDir);
      refreshSummary();
    } catch (e) {
      showToast(errText(e), "error");
    }
  };

  const menuFor = (entry: TextureEntry): MenuItem[] => [
    { label: "View", icon: "eye", onClick: () => setSelected(entry) },
    { label: "Open in editor", icon: "pencil", onClick: () => { setPendingTexture(entry.rel); navigate("editor"); } },
    {
      label: "Open in new window",
      icon: "external",
      disabled: !packDir,
      onClick: () => {
        if (packDir) void api.openEditorWindow("texture", packDir, entry.rel).catch((err) => showToast(errText(err), "error"));
      },
    },
    {
      label: "Open in external editor",
      icon: "external",
      onClick: () => void api.openFile(entry.path).catch((err) => showToast(errText(err), "error")),
    },
    { label: "Export copy…", icon: "download", onClick: () => void handleExportCopy(entry) },
    { sep: true },
    { label: "Reveal in Explorer", icon: "folder", onClick: () => void api.openPath(entry.path, true).catch(() => undefined) },
    {
      label: "Copy path",
      icon: "file",
      onClick: () => void copyText(entry.path).then((ok) => showToast(ok ? "Path copied" : "Could not copy the path", ok ? "ok" : "error")),
    },
    { sep: true },
    { label: "Delete…", icon: "trash", danger: true, disabled: busy, onClick: () => void handleDelete(entry) },
  ];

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
        <span className="muted small" title="Ctrl-click thumbnails to select several for ZIP export">
          {loading ? "Scanning pack…" : `${fmtNumber(filtered.length)} of ${fmtNumber(entries.length)} PNGs`}
        </span>
        {picked.size > 0 && (
          <>
            <span className="badge badge-ok">{picked.size} selected</span>
            <button className="btn btn-ghost btn-sm" onClick={() => setPicked(new Set())}>
              Clear
            </button>
            <button className="btn btn-primary btn-sm" onClick={() => void exportPicked()} title="Save the selected textures (with their .png.mcmeta sidecars) as a ZIP">
              <Icon name="download" size={14} /> Export ZIP…
            </button>
          </>
        )}
        <button className="btn btn-primary btn-sm" onClick={() => setCreateMode({ mode: "new" })} title="Create a blank texture in the pack">
          <Icon name="plus" size={14} /> New texture
        </button>
        <button
          className="btn btn-ghost btn-sm"
          onClick={() => void pickPng("Choose a PNG image to import into the pack").then((src) => { if (src) setCreateMode({ mode: "import", source: src }); })}
          title="Import an existing PNG as a pack texture"
        >
          <Icon name="download" size={14} /> Import image
        </button>
        <button className="btn btn-ghost btn-sm" onClick={() => load(packDir)} disabled={loading}>
          <Icon name="refresh" size={14} /> Refresh
        </button>
      </div>

      <div className="card cat-bar">
        <div className="res-chips cat-chips">
          {TEXTURE_CATS.map((c) => {
            const n = c.id === "all" ? entries.length : (catCounts.get(c.id) ?? 0);
            return (
              <button
                key={c.id}
                className={`res-chip ${cat === c.id ? "active" : ""} ${n === 0 ? "cat-zero" : ""}`}
                onClick={() => setCat(c.id)}
                title={`${n} texture(s)`}
              >
                {c.label} <span className="cat-count">{n}</span>
              </button>
            );
          })}
        </div>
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
                  <TexThumb
                    key={e.rel}
                    entry={e}
                    selected={selected?.rel === e.rel}
                    picked={picked.has(e.rel)}
                    onSelect={(ev) => {
                      if (ev.ctrlKey || ev.metaKey) togglePick(e.rel);
                      else setSelected(e);
                    }}
                    onContext={(ev) => {
                      setSelected(e);
                      openMenu(ev, menuFor(e));
                    }}
                  />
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
      <ContextMenuView menu={menu} onClose={closeMenu} />
      {createMode && packDir && (
        <TextureCreateModal
          packDir={packDir}
          initial={createMode}
          dirs={dirs}
          onClose={() => setCreateMode(null)}
          onCreated={handleCreated}
        />
      )}

    </div>
  );
}
