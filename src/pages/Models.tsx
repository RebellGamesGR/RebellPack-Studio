import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, baseName, errText, joinPath, type JsonCheck } from "../api";
import { Icon } from "../components/Icon";
import { ModelVisual, type ModelJson } from "../components/ModelVisual";
import { useStudio } from "../store";

export default function Models() {
  const { packDir, confirm, run, addLog, setStatus, showToast, selectPack, busy } = useStudio();
  const [folder, setFolder] = useState("");
  const [models, setModels] = useState<{ rel: string; src: "pack" | "vanilla" }[]>([]);
  const [source, setSource] = useState<"pack" | "vanilla">("pack");
  const [vanillaAvailable, setVanillaAvailable] = useState(true);
  const [newName, setNewName] = useState("");
  const [query, setQuery] = useState("");
  const [current, setCurrent] = useState<string | null>(null);
  const [content, setContent] = useState("");
  const [saved, setSaved] = useState("");
  const [check, setCheck] = useState<JsonCheck | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [missingModelsDir, setMissingModelsDir] = useState(false);
  const [undoCount, setUndoCount] = useState(0);
  const [mode, setMode] = useState<"visual" | "json">("visual");
  const undoRef = useRef<string[]>([]);
  const loadedFor = useRef("");

  // Pack models + every vanilla 26.4 model (modern packs ship no models folder of their own).
  const loadModels = useCallback(
    async (dir: string) => {
      const modelsDir = joinPath(dir, "assets/minecraft/models");
      setFolder(modelsDir);
      try {
        const l = await api.listAllModels(dir);
        setModels([
          ...l.pack.map((rel) => ({ rel, src: "pack" as const })),
          ...l.vanilla.map((rel) => ({ rel, src: "vanilla" as const })),
        ]);
        setVanillaAvailable(l.vanillaAvailable);
        setMissingModelsDir(l.pack.length === 0);
        setListError(null);
        if (l.pack.length > 0) {
          addLog(`Loaded ${l.pack.length} model file(s) from the pack + ${l.vanilla.length} vanilla model(s)`, "cmd");
        }
      } catch (e) {
        setModels([]);
        setListError(errText(e));
      }
    },
    [addLog],
  );

  useEffect(() => {
    if (!packDir) {
      loadedFor.current = "";
      setFolder("");
      setModels([]);
      setCurrent(null);
      setContent("");
      setSaved("");
      setMissingModelsDir(false);
      return;
    }
    if (loadedFor.current === packDir) return;
    loadedFor.current = packDir;
    setCurrent(null);
    setContent("");
    setSaved("");
    setCheck(null);
    void loadModels(packDir);
  }, [packDir, loadModels]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? models.filter((m) => m.rel.toLowerCase().includes(q)) : models;
  }, [models, query]);
  const packModelCount = useMemo(() => models.filter((m) => m.src === "pack").length, [models]);

  const dirty = content !== saved;

  // The visual tab needs a JSON object; anything unparsable falls back to the JSON tab.
  const parsed = useMemo<{ ok: true; value: ModelJson } | { ok: false; error: string }>(() => {
    try {
      const v = JSON.parse(content);
      if (v && typeof v === "object" && !Array.isArray(v)) return { ok: true, value: v as ModelJson };
      return { ok: false, error: "The model JSON is not an object" };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : "Invalid JSON" };
    }
  }, [content]);
  const isItemDef = Boolean(current && current.startsWith("items/"));
  const visualOk = parsed.ok && mode === "visual" && !isItemDef;

  // item definitions point at a model: {"model": {"type": "minecraft:model", "model": "minecraft:item/oak_door"}}
  const defModelRef = useMemo(() => {
    if (!parsed.ok || !isItemDef) return null;
    const m = parsed.value.model as unknown;
    if (typeof m === "string") return m;
    if (m && typeof m === "object" && typeof (m as Record<string, unknown>).model === "string") {
      return (m as Record<string, unknown>).model as string;
    }
    return null;
  }, [parsed, isItemDef]);
  const defModelRel = defModelRef ? defModelRef.replace(/^minecraft:/, "") + ".json" : null;

  const onVisualChange = (next: ModelJson) => {
    editContent(JSON.stringify(next, null, 2) + "\n");
  };

  const pushUndo = (prev: string) => {
    undoRef.current.push(prev);
    if (undoRef.current.length > 100) undoRef.current.shift();
    setUndoCount(undoRef.current.length);
  };
  const editContent = (next: string) => {
    pushUndo(content);
    setContent(next);
  };
  const undoEdit = () => {
    const prev = undoRef.current.pop();
    if (prev === undefined) return;
    setContent(prev);
    setUndoCount(undoRef.current.length);
  };

  const handleSelect = async (rel: string) => {
    if (dirty) {
      const ok = await confirm({
        title: "Unsaved changes",
        message: `Discard unsaved changes to ${current}?`,
        confirmLabel: "Discard changes",
        danger: true,
      });
      if (!ok) return;
    }
    try {
      const res = await api.readModelSource(packDir, rel);
      setCurrent(rel);
      setMode(rel.startsWith("items/") ? "json" : "visual");
      setSource(res.source === "vanilla" ? "vanilla" : "pack");
      setContent(res.text);
      setSaved(res.text);
      setCheck(null);
      undoRef.current = [];
      setUndoCount(0);
      setStatus(
        res.source === "vanilla"
          ? `Opened ${rel} from the vanilla library — Save writes a copy into your pack`
          : `Opened ${rel}`,
      );
    } catch (e) {
      showToast(errText(e), "error");
    }
  };

  const handleValidate = async () => {
    const res = await api.validateJson(content);
    setCheck(res);
    if (res.ok) {
      addLog(`JSON valid${current ? ` — ${current}` : ""}`, "ok");
      setStatus("Valid JSON");
    } else {
      addLog(`Invalid JSON${current ? ` in ${current}` : ""}: ${res.error}`, "error");
      setStatus(`Invalid JSON at line ${res.line ?? "?"}, column ${res.column ?? "?"}`);
    }
  };

  const handleSave = async () => {
    if (!current) return;
    const res = await api.validateJson(content);
    setCheck(res);
    if (!res.ok) {
      const ok = await confirm({
        title: "Invalid JSON",
        message: `This file is not valid JSON:\n\n${res.error}\n\nSave anyway without reformatting?`,
        confirmLabel: "Save anyway",
        danger: true,
      });
      if (!ok) return;
    }
    const path = joinPath(folder, current);
    const out = await run("Saving model…", async () => {
      await api.writeText(path, content, res.ok);
      const fresh = await api.readText(path);
      return fresh;
    });
    if (out !== undefined) {
      setContent(out);
      setSaved(out);
      setSource("pack");
      setModels((prev) => prev.map((m) => (m.rel === current ? { ...m, src: "pack" } : m)));
      setMissingModelsDir(false);
      addLog(`Saved ${current}`, "ok");
      setStatus(`Saved ${current}`);
      showToast(`Saved ${baseName(current)}`, "ok");
    }
  };

  const createModel = async () => {
    if (!packDir) return;
    let name = newName.trim().replace(/\\/g, "/").replace(/^\/+/, "");
    if (!name) return;
    if (!name.toLowerCase().endsWith(".json")) name += ".json";
    const template =
      JSON.stringify({ parent: "minecraft:block/cube_all", textures: { all: "minecraft:block/oak_planks" } }, null, 2) + "\n";
    const path = joinPath(folder, name);
    const ok = await run("Creating model…", async () => {
      await api.writeText(path, template, true);
      return true;
    });
    if (!ok) return;
    setNewName("");
    // clear any unsaved state so opening the new file needs no "discard" round-trip
    if (dirty) {
      const discard = await confirm({
        title: "Unsaved changes",
        message: `Discard unsaved changes to ${current} and open the new model ${name}?`,
        confirmLabel: "Discard changes",
        danger: true,
      });
      if (!discard) {
        addLog(`Created ${name}`, "ok");
        await loadModels(packDir);
        return;
      }
      setContent("");
      setSaved("");
    }
    addLog(`Created ${name} with a cube_all template`, "ok");
    await loadModels(packDir);
    await handleSelect(name);
  };

  const downloadVanilla = async () => {
    const res = await run("Downloading vanilla library…", async () => api.downloadVanilla());
    if (res && packDir) {
      setVanillaAvailable(res.available);
      showToast("Vanilla library downloaded", "ok");
      await loadModels(packDir);
    }
  };

  const handleRemapCurrent = async () => {
    if (!current) return;
    try {
      const r = await api.remapJsonText(content);
      editContent(r.content);
      addLog(`Remapped ${r.changes} texture path(s) in ${current} — click Save to apply`, r.changes ? "ok" : "info");
      setStatus(r.changes ? `Remapped ${r.changes} texture path(s) — not saved yet` : "No legacy texture paths found");
      if (r.changes === 0) showToast("No legacy texture paths found", "info");
    } catch (e) {
      showToast(errText(e), "error");
    }
  };

  const handleRemapAll = async () => {
    if (!folder) return;
    if (packModelCount === 0) {
      showToast("No models in this pack yet — save one first", "info");
      return;
    }
    const ok = await confirm({
      title: "Remap all models",
      message: `A backup ZIP of the models folder is created first.\n\nThen every JSON model in ${baseName(folder)} gets legacy texture paths rewritten to modern names.\n\nContinue?`,
      confirmLabel: "Backup & remap all",
      danger: true,
    });
    if (!ok) return;
    const res = await run("Remapping all models…", async () => {
      addLog(`Remapping all models in ${folder} …`, "cmd");
      const r = await api.remapAllModels(folder);
      addLog(`Backup: ${r.backup}`, "info");
      addLog(`Remapped ${r.changed} model file(s), ${r.failed} failed`, r.failed ? "warn" : "ok");
      return r;
    });
    if (res) {
      showToast(`Remapped ${res.changed} model file(s)`, "ok");
      setStatus(`Remapped ${res.changed} model(s), ${res.failed} failed`);
      if (current) {
        try {
          const fresh = await api.readText(joinPath(folder, current));
          setContent(fresh);
          setSaved(fresh);
        } catch {
          /* ignore */
        }
      }
    }
  };

  if (!packDir) {
    return (
      <div className="page">
        <div className="card hero-empty">
          <div className="hero-glyph">
            <Icon name="braces" size={40} />
          </div>
          <h2>Model JSON editor</h2>
          <p>Select a resource pack to edit its model JSON files and remap legacy texture paths.</p>
          <button className="btn btn-primary btn-lg" onClick={() => void selectPack()}>
            <Icon name="folder" size={18} /> Select pack folder
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="page page-fill">
      <div className="card models-toolbar">
        <div className="grow folder-chip" title={folder}>
          <Icon name="folder" size={16} />
          <span className="ellipsis">{folder || "No models folder"}</span>
        </div>
        <button className="btn btn-ghost btn-sm" onClick={() => void handleValidate()} disabled={!current}>
          <Icon name="shield" size={14} /> Validate JSON
        </button>
        <button className="btn btn-ghost btn-sm" onClick={() => void handleRemapCurrent()} disabled={!current || busy}>
          <Icon name="sliders" size={14} /> Remap texture paths
        </button>
        <button className="btn btn-ghost btn-sm" onClick={() => void handleRemapAll()} disabled={!models.length || busy}>
          <Icon name="zap" size={14} /> Remap all models
        </button>
        <button className="btn btn-ghost btn-sm" onClick={undoEdit} disabled={!current || undoCount === 0} title="Undo the last edit (Ctrl+Z)">
          <Icon name="refresh" size={14} /> Undo{undoCount ? ` (${undoCount})` : ""}
        </button>
        <button className="btn btn-primary btn-sm" onClick={() => void handleSave()} disabled={!current || busy || (!dirty && source !== "vanilla")}>
          <Icon name="save" size={14} /> Save
        </button>
      </div>

      {listError && (
        <div className="card error-card">
          <Icon name="alert" size={16} /> {listError}
        </div>
      )}

      <div className="models-layout">
        <div className="card models-list-card">
          <div className="search-field">
            <Icon name="search" size={15} />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter models…" spellCheck={false} />
          </div>
          <div className="new-model-row">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="New: block/my_model.json"
              spellCheck={false}
              onKeyDown={(e) => {
                if (e.key === "Enter") void createModel();
              }}
            />
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => void createModel()}
              disabled={!newName.trim() || busy}
              title="Create a new model JSON in your pack (cube_all template)"
            >
              <Icon name="plus" size={13} /> New
            </button>
          </div>
          <div className="models-list">
            {filtered.length === 0 ? (
              <div className="empty-inline small">
                <Icon name="braces" size={16} />
                <span>
                  {missingModelsDir
                    ? "Your pack ships no models of its own (modern packs don't) — pick a vanilla model on the right, or create a new one above."
                    : models.length === 0
                      ? "No JSON models found."
                      : "No models match the filter."}
                </span>
              </div>
            ) : (
              filtered.map((m) => (
                <button
                  key={`${m.src}:${m.rel}`}
                  className={`model-item ${current === m.rel ? "active" : ""}`}
                  onClick={() => void handleSelect(m.rel)}
                  title={m.src === "vanilla" ? `${m.rel} (vanilla — saving writes a copy into your pack)` : m.rel}
                >
                  <Icon name="braces" size={13} />
                  <span className="ellipsis">{m.rel}</span>
                  {m.src === "vanilla" && <span className="model-src muted small">vanilla</span>}
                </button>
              ))
            )}
          </div>
          <div className="models-count muted small">
            {filtered.length} of {models.length} model(s){packModelCount ? ` · ${packModelCount} in pack` : ""}
          </div>
          {packModelCount === 0 && !vanillaAvailable && (
            <div className="vanilla-prompt">
              <span className="muted small">Vanilla models need the client jar (~40 MB, one click).</span>
              <button className="btn btn-ghost btn-sm" onClick={() => void downloadVanilla()} disabled={busy}>
                <Icon name="download" size={13} /> Download vanilla
              </button>
            </div>
          )}
        </div>

        <div className="card editor-card">
          <div className="editor-head">
            <span className="mono ellipsis">{current ?? "No model selected"}</span>
            {current && (
              <div className="mode-tabs" role="tablist" aria-label="Editor mode">
                <button
                  className={`mode-tab ${mode === "visual" ? "active" : ""}`}
                  onClick={() => setMode("visual")}
                  disabled={!parsed.ok || isItemDef}
                  title={
                    isItemDef
                      ? "Item definitions are edited as JSON — open the model they point at to use the visual editor"
                      : parsed.ok
                        ? "Edit cubes, faces and textures visually"
                        : `Fix the JSON first: ${parsed.ok ? "" : parsed.error}`
                  }
                >
                  <Icon name="cube" size={13} /> Visual
                </button>
                <button className={`mode-tab ${mode === "json" ? "active" : ""}`} onClick={() => setMode("json")}>
                  <Icon name="braces" size={13} /> JSON
                </button>
              </div>
            )}
            {current && source === "vanilla" && (
              <span className="badge badge-muted" title="This model comes from the vanilla jar — Save writes a copy into your pack">
                vanilla
              </span>
            )}
            {current && (
              <span className={`badge ${dirty ? "badge-warn" : "badge-ok"}`}>{dirty ? "Unsaved" : "Saved"}</span>
            )}
            {current && check && (
              <span className={`badge ${check.ok ? "badge-ok" : "badge-err"}`}>
                {check.ok ? "Valid JSON" : `Invalid · line ${check.line ?? "?"}`}
              </span>
            )}
          </div>
          {current && isItemDef ? (
            <div className="def-card">
              <div className="banner-warn small">
                <Icon name="info" size={14} /> This is a modern <strong>item definition</strong> (
                <span className="mono">assets/minecraft/items/{current.replace(/^items\//, "")}</span>) — it tells the game
                which model an item uses. It has no geometry of its own.
              </div>
              {defModelRel && (
                <div className="def-model-row">
                  <span className="muted small">Points at model</span>
                  <span className="mono">{defModelRel.replace(/\.json$/, "")}</span>
                  <button className="btn btn-primary btn-sm" onClick={() => void handleSelect(defModelRel)}>
                    <Icon name="cube" size={13} /> Open model
                  </button>
                </div>
              )}
              <div className="muted small">
                Edit the definition on the JSON tab (change the model, or add <span className="mono">tints</span>); open the
                model above for the visual editor. Saving writes a copy into your pack.
              </div>
            </div>
          ) : null}
          {current && !isItemDef && mode === "visual" && !parsed.ok ? (
            <div className="empty-inline grow-center">
              <Icon name="alert" size={20} />
              <span>
                The JSON cannot be shown visually right now ({parsed.ok ? "" : parsed.error}). Switch to the JSON tab to fix
                it.
                <br />
                <button className="btn btn-ghost btn-sm" onClick={() => setMode("json")}>
                  Open JSON tab
                </button>
              </span>
            </div>
          ) : current && visualOk && parsed.ok ? (
            <div className="mv-host">
              <ModelVisual key={current} value={parsed.value} onChange={onVisualChange} packDir={packDir} modelRel={current} onOpenModel={(rel) => void handleSelect(rel)} />
              <div className="editor-foot">
                <span className="muted small">
                  Changes are written into the model JSON as you edit — press Save to store the file.
                </span>
              </div>
            </div>
          ) : current ? (
            <>
              <textarea
                className="json-editor"
                value={content}
                spellCheck={false}
                onChange={(e) => editContent(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
                    e.preventDefault();
                    void handleSave();
                  }
                  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) {
                    e.preventDefault();
                    undoEdit();
                  }
                  if (e.key === "Tab") {
                    e.preventDefault();
                    const el = e.currentTarget;
                    const start = el.selectionStart;
                    const end = el.selectionEnd;
                    const next = content.slice(0, start) + "  " + content.slice(end);
                    editContent(next);
                    requestAnimationFrame(() => {
                      el.selectionStart = el.selectionEnd = start + 2;
                    });
                  }
                }}
              />
              <div className="editor-foot">
                <span className="muted small">{content.split("\n").length} lines</span>
                {check && !check.ok && <span className="error-text small">{check.error}</span>}
              </div>
            </>
          ) : (
            <div className="empty-inline grow-center">
              <Icon name="braces" size={22} />
              <span>
                {missingModelsDir
                  ? "Pick any vanilla model from the left list — it opens in the visual editor and Save writes a copy into your pack under assets/minecraft/models. Or type a name above and press New."
                  : "Pick a model file on the left to edit it."}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
