import { useEffect, useMemo, useRef, useState } from "react";
import { api, baseName, errText, joinPath, type JsonCheck } from "../api";
import { Icon } from "../components/Icon";
import { ModelVisual, type ModelJson } from "../components/ModelVisual";
import { useStudio } from "../store";

export default function Models() {
  const { packDir, confirm, run, addLog, setStatus, showToast, selectPack, busy } = useStudio();
  const [folder, setFolder] = useState("");
  const [models, setModels] = useState<string[]>([]);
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
    setMissingModelsDir(false);
    const modelsDir = joinPath(packDir, "assets/minecraft/models");
    api
      .listModels(modelsDir)
      .then((list) => {
        setFolder(modelsDir);
        setModels(list);
        setListError(null);
        setMissingModelsDir(false);
        if (list.length > 0) addLog(`Loaded ${list.length} model file(s) from ${modelsDir}`, "cmd");
      })
      .catch((e) => {
        // Modern packs ship without a models folder — say so instead of listing the pack root.
        setFolder(modelsDir);
        setModels([]);
        setListError(null);
        setMissingModelsDir(true);
        addLog(`No models folder in ${baseName(packDir)} (${errText(e)})`, "info");
      });
  }, [packDir, addLog]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? models.filter((m) => m.toLowerCase().includes(q)) : models;
  }, [models, query]);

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
  const visualOk = parsed.ok && mode === "visual";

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
    const path = joinPath(folder, rel);
    try {
      const text = await api.readText(path);
      setCurrent(rel);
      setContent(text);
      setSaved(text);
      setCheck(null);
      undoRef.current = [];
      setUndoCount(0);
      setStatus(`Opened ${rel}`);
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
      addLog(`Saved ${current}`, "ok");
      setStatus(`Saved ${current}`);
      showToast(`Saved ${baseName(current)}`, "ok");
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
        <button className="btn btn-primary btn-sm" onClick={() => void handleSave()} disabled={!current || !dirty || busy}>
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
          <div className="models-list">
            {filtered.length === 0 ? (
              <div className="empty-inline small">
                <Icon name="braces" size={16} />
                <span>
                  {missingModelsDir
                    ? "This pack has no assets/minecraft/models folder."
                    : models.length === 0
                      ? "No JSON models found in this folder."
                      : "No models match the filter."}
                </span>
              </div>
            ) : (
              filtered.map((m) => (
                <button key={m} className={`model-item ${current === m ? "active" : ""}`} onClick={() => void handleSelect(m)} title={m}>
                  <Icon name="braces" size={13} />
                  <span className="ellipsis">{m}</span>
                </button>
              ))
            )}
          </div>
          <div className="models-count muted small">{filtered.length} file(s)</div>
        </div>

        <div className="card editor-card">
          <div className="editor-head">
            <span className="mono ellipsis">{current ?? "No model selected"}</span>
            {current && (
              <div className="mode-tabs" role="tablist" aria-label="Editor mode">
                <button
                  className={`mode-tab ${mode === "visual" ? "active" : ""}`}
                  onClick={() => setMode("visual")}
                  disabled={!parsed.ok}
                  title={parsed.ok ? "Edit cubes, faces and textures visually" : `Fix the JSON first: ${parsed.ok ? "" : parsed.error}`}
                >
                  <Icon name="cube" size={13} /> Visual
                </button>
                <button className={`mode-tab ${mode === "json" ? "active" : ""}`} onClick={() => setMode("json")}>
                  <Icon name="braces" size={13} /> JSON
                </button>
              </div>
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
          {current && mode === "visual" && !parsed.ok ? (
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
              <ModelVisual key={current} value={parsed.value} onChange={onVisualChange} packDir={packDir} modelRel={current} />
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
                  ? "Modern packs rarely ship JSON models — the game generates block and item models. Add an assets/minecraft/models folder and it will appear here."
                  : "Pick a model file on the left to edit it."}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
