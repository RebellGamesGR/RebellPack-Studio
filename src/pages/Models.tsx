import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, baseName, emitPackChanged, errText, joinPath, myWindowLabel, pickJsonFile, pickSavePath, type JsonCheck } from "../api";
import { ContextMenuView, copyText, useContextMenu, type MenuItem } from "../components/ContextMenu";
import { Icon } from "../components/Icon";
import { Modal } from "../components/Modal";
import { ModelVisual, type ModelJson } from "../components/ModelVisual";
import { MODEL_CATS, modelCategory } from "../lib/categories";
import { MODEL_PRESETS, presetModelJson, type ModelPresetId } from "../lib/modelPresets";
import { useStudio } from "../store";

/** Path inside the pack for a list entry (pack rel, "models/…", "items/…" or "assets/…"). */
function modelPackPath(packDir: string, rel: string): string {
  const r = rel.replace(/\\/g, "/").replace(/^\/+/, "");
  if (r.startsWith("assets/")) return joinPath(packDir, r);
  if (r.startsWith("items/") || r.startsWith("models/")) return joinPath(packDir, `assets/minecraft/${r}`);
  return joinPath(packDir, `assets/minecraft/models/${r}`);
}

/** Pack-relative "assets/…" form of a list entry, for delete/import commands. */
function modelAssetsRel(rel: string): string {
  const r = rel.replace(/\\/g, "/").replace(/^\/+/, "");
  if (r.startsWith("assets/")) return r;
  if (r.startsWith("items/") || r.startsWith("models/")) return `assets/minecraft/${r}`;
  return `assets/minecraft/models/${r}`;
}

/** List-entry form for a freshly imported "assets/minecraft/…" path: block/item models use the
 *  pack rel (`block/x.json`), item definitions keep `items/x.json`. */
export function assetsRelToListRel(assetsRel: string): string {
  const r = assetsRel.replace(/^assets\/minecraft\//, "");
  return r.startsWith("items/") ? r : r.replace(/^models\//, "");
}

type ModelModalState = { mode: "gallery" } | { mode: "import"; source: string };

type NameModalState = { mode: "duplicate" | "rename"; rel: string };

/** Duplicate or rename a model file in the pack (a copy is written, then the old file is removed on rename). */
function ModelNameModal({
  packDir,
  state,
  onClose,
  onDone,
}: {
  packDir: string;
  state: NameModalState;
  onClose: () => void;
  onDone: (newRel: string) => void;
}) {
  const { busy } = useStudio();
  const dir = state.rel.includes("/") ? state.rel.slice(0, state.rel.lastIndexOf("/") + 1) : "";
  const base = baseName(state.rel).replace(/\.json$/i, "");
  const [name, setName] = useState(state.mode === "duplicate" ? `${base}_copy` : base);
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);

  const clean = name.trim().replace(/\.json$/i, "").replace(/[^A-Za-z0-9_.-]/g, "_");
  const newRel = `${dir}${clean}.json`;
  const unchanged = state.mode === "rename" && newRel === state.rel;
  const valid = clean.length > 0 && clean !== "." && clean !== ".." && !unchanged;

  const submit = async () => {
    if (!valid || working) return;
    setWorking(true);
    setError(null);
    try {
      const fromAbs = modelPackPath(packDir, state.rel);
      const toAbs = modelPackPath(packDir, newRel);
      let exists = false;
      try {
        await api.readText(toAbs);
        exists = true;
      } catch {
        exists = false;
      }
      if (exists) {
        setError(`“${newRel}” already exists in the pack — pick another name.`);
        return;
      }
      await api.copyFile(fromAbs, toAbs);
      if (state.mode === "rename") {
        await api.deletePackFile(packDir, modelAssetsRel(state.rel));
      }
      onDone(newRel);
    } catch (e) {
      setError(errText(e));
    } finally {
      setWorking(false);
    }
  };

  return (
    <Modal
      title={state.mode === "duplicate" ? "Duplicate model" : "Rename model"}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost intent-close" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" onClick={() => void submit()} disabled={!valid || working || busy}>
            <Icon name={state.mode === "duplicate" ? "plus" : "check"} size={15} />
            {state.mode === "duplicate" ? "Duplicate" : "Rename"}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <div className="field">
          <span className="field-label">Original</span>
          <div className="field-value mono small" title={state.rel}>
            {state.rel}
          </div>
        </div>
        <label className="field">
          <span className="field-label">
            New file name — saved as <span className="mono">{newRel || "…"}</span>
          </span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            spellCheck={false}
            autoFocus
            onKeyDown={(e) => {
              if (e.key === "Enter") void submit();
            }}
          />
        </label>
      </div>
      {unchanged && <div className="muted small">Type a different name to rename the file.</div>}
      {error && <div className="error-card">{error}</div>}
      <div className="muted small">
        {state.mode === "duplicate"
          ? "The model file is copied in the same folder; the original is untouched. Change its textures afterwards in the editor."
          : "The file is moved to the new name. Texture and model references written by hand elsewhere are not rewritten."}
      </div>
    </Modal>
  );
}

function NewModelModal({
  packDir,
  initial,
  onClose,
  onCreated,
}: {
  packDir: string;
  initial: ModelModalState;
  onClose: () => void;
  onCreated: (listRel: string) => void;
}) {
  const { busy, addLog, showToast } = useStudio();
  const isImport = initial.mode === "import";
  const [preset, setPreset] = useState<ModelPresetId>("cube");
  const [name, setName] = useState(isImport ? baseName(initial.source).replace(/\.json$/i, "") : "my_model");
  const [dest, setDest] = useState<"block" | "item" | "definition">("block");
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);

  const presetDef = MODEL_PRESETS.find((x) => x.id === preset) ?? MODEL_PRESETS[0];
  const effectiveDest = isImport ? dest : presetDef.folder === "item" ? "item" : "block";
  const cleanName = name.trim().replace(/\\/g, "/").replace(/^\/+/, "").replace(/\.json$/i, "");
  const jsonName = cleanName ? `${cleanName}.json` : "";
  const assetsRel =
    effectiveDest === "definition"
      ? `assets/minecraft/items/${jsonName}`
      : effectiveDest === "item"
        ? `assets/minecraft/models/item/${jsonName}`
        : `assets/minecraft/models/block/${jsonName}`;
  const valid = Boolean(jsonName);

  const submit = async () => {
    if (!valid || working) return;
    setWorking(true);
    setError(null);
    try {
      if (isImport) {
        await api.importJsonFile(packDir, initial.source, assetsRel);
        addLog(`Imported ${assetsRel}`, "ok");
      } else {
        await api.writeText(modelPackPath(packDir, assetsRel), presetModelJson(preset), true);
        addLog(`Created ${assetsRel} from the ${presetDef.label} template`, "ok");
      }
      showToast(isImport ? "Model imported" : "Model created", "ok");
      onCreated(assetsRelToListRel(assetsRel));
    } catch (e) {
      setError(errText(e));
    } finally {
      setWorking(false);
    }
  };

  return (
    <Modal
      title={isImport ? "Import model JSON" : "New model"}
      onClose={onClose}
      wide
      footer={
        <>
          <button className="btn btn-ghost intent-close" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" onClick={() => void submit()} disabled={!valid || working || busy}>
            <Icon name="check" size={15} /> {isImport ? "Import & open" : "Create & open"}
          </button>
        </>
      }
    >
      {isImport ? (
        <div className="form-grid">
          <div className="field">
            <span className="field-label">Source file</span>
            <div className="field-value mono small" title={initial.source}>
              {initial.source}
            </div>
          </div>
          <div className="field">
            <span className="field-label">Import as</span>
            <div className="res-chips">
              {(
                [
                  ["block", "Block model"],
                  ["item", "Item model"],
                  ["definition", "Item definition"],
                ] as const
              ).map(([id, label]) => (
                <button key={id} className={`res-chip ${dest === id ? "active" : ""}`} onClick={() => setDest(id)}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          <label className="field">
            <span className="field-label">File name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="my_model" spellCheck={false} />
          </label>
        </div>
      ) : (
        <>
          <div className="field">
            <span className="field-label">Template</span>
            <div className="choice-cards choice-cards-grid">
              {MODEL_PRESETS.map((pr) => (
                <button
                  key={pr.id}
                  type="button"
                  className={`choice-card ${preset === pr.id ? "active" : ""}`}
                  onClick={() => setPreset(pr.id)}
                >
                  <span className="choice-icon">
                    <Icon name={pr.folder === "item" ? "image" : "cube"} size={18} />
                  </span>
                  <span className="choice-copy">
                    <span className="choice-title">{pr.label}</span>
                    <span className="choice-desc">{pr.desc}</span>
                  </span>
                  <span className={`choice-radio ${preset === pr.id ? "on" : ""}`} />
                </button>
              ))}
            </div>
          </div>
          <label className="field">
            <span className="field-label">
              File name — saved as <span className="mono">{assetsRel || "…"}</span>
            </span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="my_model"
              spellCheck={false}
              onKeyDown={(e) => {
                if (e.key === "Enter") void submit();
              }}
            />
          </label>
        </>
      )}
      {error && <div className="error-card">{error}</div>}
      <div className="template-preview muted">
        <Icon name="braces" size={15} />
        <span>
          Will create: <span className="mono">{assetsRel || "…"}</span>
          {isImport ? " — JSON is validated and pretty-printed." : ` — ${presetDef.label} template, texture hints set so it renders at once.`}
        </span>
      </div>
    </Modal>
  );
}

export default function Models(props?: { initialRel?: string }) {
  const initialRel = props?.initialRel ?? "";
  const { packDir, confirm, run, addLog, setStatus, showToast, selectPack, busy, refreshSummary } = useStudio();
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
  const [cat, setCat] = useState("all");
  const [modelModal, setModelModal] = useState<ModelModalState | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [bbPath, setBbPath] = useState<string | null>(null);
  const [nameModal, setNameModal] = useState<NameModalState | null>(null);
  const { menu, open: openMenu, close: closeMenu } = useContextMenu();
  const undoRef = useRef<string[]>([]);
  const loadedFor = useRef("");
  const initialTried = useRef(false);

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
    api.findBlockbench().then(setBbPath).catch(() => setBbPath(null));
  }, []);

  useEffect(() => {
    if (!packDir) {
      loadedFor.current = "";
      setFolder("");
      setModels([]);
      setCurrent(null);
      setContent("");
      setSaved("");
      setMissingModelsDir(false);
      setPicked(new Set());
      return;
    }
    if (loadedFor.current === packDir) return;
    loadedFor.current = packDir;
    setPicked(new Set());
    setCurrent(null);
    setContent("");
    setSaved("");
    setCheck(null);
    void loadModels(packDir);
  }, [packDir, loadModels]);

  const catCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const it of models) {
      const c = modelCategory(it.rel);
      m.set(c, (m.get(c) ?? 0) + 1);
    }
    return m;
  }, [models]);

  const inCat = useMemo(() => (cat === "all" ? models : models.filter((m) => modelCategory(m.rel) === cat)), [models, cat]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? inCat.filter((m) => m.rel.toLowerCase().includes(q)) : inCat;
  }, [inCat, query]);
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

  // Pop-out window: open the model named in the URL once the list has loaded.
  useEffect(() => {
    if (!initialRel || initialTried.current || !packDir || models.length === 0) return;
    initialTried.current = true;
    void handleSelect(initialRel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialRel, packDir, models]);

  // Another window saved a model: reload it here if it is the open one and has no local edits.
  const liveRef = useRef({ current: "", dirty: false, packDir: "" });
  liveRef.current = { current: current ?? "", dirty: content !== saved, packDir };
  useEffect(() => {
    let un: (() => void) | undefined;
    let cancelled = false;
    listen<{ rel: string; kind: string; from: string }>("pack-changed", async (ev) => {
      const p = ev.payload;
      if (!p || p.kind !== "model" || p.from === myWindowLabel()) return;
      const live = liveRef.current;
      if (!live.packDir) return;
      if (live.current && modelAssetsRel(live.current) === modelAssetsRel(p.rel) && !live.dirty) {
        try {
          const fresh = await api.readText(modelPackPath(live.packDir, live.current));
          setContent(fresh);
          setSaved(fresh);
          setCheck(null);
          addLog(`Reloaded ${live.current} (saved in another window)`, "info");
        } catch {
          /* file may have been deleted in the other window */
        }
      }
    })
      .then((fn) => {
        if (cancelled) fn();
        else un = fn;
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      un?.();
    };
  }, [addLog]);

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
    const path = modelPackPath(packDir, current);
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
      void emitPackChanged(current, "model");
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

  const handleModelCreated = async (listRel: string) => {
    setModelModal(null);
    if (!packDir) return;
    await loadModels(packDir);
    await handleSelect(listRel);
    refreshSummary();
  };

  const handleModelExport = async (m: { rel: string; src: string }) => {
    if (!packDir || m.src !== "pack") return;
    const dest = await pickSavePath("Export a copy of this model", baseName(m.rel), "json");
    if (!dest) return;
    try {
      await api.copyFile(modelPackPath(packDir, m.rel), dest);
      addLog(`Exported model copy → ${dest}`, "ok");
      showToast("Model exported", "ok");
    } catch (e) {
      showToast(errText(e), "error");
    }
  };

  const handleModelDelete = async (m: { rel: string; src: string }) => {
    if (!packDir || m.src !== "pack") return;
    const ok = await confirm({
      title: "Delete model?",
      message: `Delete ${m.rel} from the pack?\n\nThis cannot be undone.`,
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    try {
      await api.deletePackFile(packDir, modelAssetsRel(m.rel));
      addLog(`Deleted ${m.rel}`, "warn");
      showToast("Model deleted", "ok");
      if (current === m.rel) {
        setCurrent(null);
        setContent("");
        setSaved("");
      }
      await loadModels(packDir);
      refreshSummary();
    } catch (e) {
      showToast(errText(e), "error");
    }
  };

  const togglePick = (m: { rel: string; src: "pack" | "vanilla" }) => {
    if (m.src !== "pack") return;
    const k = `${m.src}:${m.rel}`;
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  };

  const exportPickedZip = async () => {
    if (!packDir) return;
    const rels = models.filter((m) => m.src === "pack" && picked.has(`${m.src}:${m.rel}`)).map((m) => modelAssetsRel(m.rel));
    if (rels.length === 0) {
      showToast("Ctrl-click pack models to select them for export", "info");
      return;
    }
    const dest = await pickSavePath("Export selected models as ZIP", "models-export.zip", "zip");
    if (!dest) return;
    try {
      const r = await api.exportZip(packDir, rels, dest);
      addLog(`Exported ${r.files} model file(s) → ${dest}`, "ok");
      showToast(`Exported ${r.files} file(s) as ZIP`, "ok");
      setStatus(`Exported ${r.files} file(s) → ${dest}`);
      api.openPath(dest, true).catch(() => undefined);
    } catch (e) {
      showToast(errText(e), "error");
    }
  };

  const collectTextureRels = (text: string): string[] => {
    const out = new Set<string>();
    try {
      const doc = JSON.parse(text) as { textures?: Record<string, unknown> };
      for (const v of Object.values(doc.textures ?? {})) {
        if (typeof v !== "string" || v.startsWith("#")) continue;
        const ref = v.replace(/^minecraft:/, "").replace(/^\/+/, "");
        if (!ref) continue;
        const path = ref.toLowerCase().endsWith(".png") ? ref : `${ref}.png`;
        out.add(`assets/minecraft/textures/${path}`);
      }
    } catch {
      /* invalid JSON — export the model file only */
    }
    return Array.from(out);
  };

  const handleExportBundle = async (m: { rel: string; src: "pack" | "vanilla" }) => {
    if (!packDir || m.src !== "pack") return;
    let text = "";
    if (current === m.rel) {
      if (dirty) {
        const ok = await confirm({
          title: "Unsaved changes",
          message: "This model has unsaved edits. The bundle exports the saved file from disk. Continue with the saved version?",
          confirmLabel: "Export saved version",
        });
        if (!ok) return;
      }
      text = content;
    } else {
      try {
        text = (await api.readModelSource(packDir, m.rel)).text;
      } catch {
        text = "";
      }
    }
    const rels = [modelAssetsRel(m.rel), ...collectTextureRels(text)];
    const defName = baseName(m.rel).replace(/\.json$/i, "") + ".zip";
    const dest = await pickSavePath("Export model + textures as ZIP", defName, "zip");
    if (!dest) return;
    try {
      const r = await api.exportZip(packDir, rels, dest);
      addLog(
        `Exported bundle: ${r.files} file(s) → ${dest}${r.skipped.length ? ` (${r.skipped.length} not in pack: ${r.skipped.join(", ")})` : ""}`,
        "ok",
      );
      showToast(`Exported ${r.files} file(s) — model + textures`, "ok");
      setStatus(`Bundle exported: ${dest}`);
      api.openPath(dest, true).catch(() => undefined);
    } catch (e) {
      showToast(errText(e), "error");
    }
  };

  const openInBlockbench = async (m: { rel: string; src: "pack" | "vanilla" }) => {
    if (!packDir || m.src !== "pack") return;
    try {
      const exe = await api.launchBlockbenchFile(modelPackPath(packDir, m.rel));
      addLog(`Opened ${m.rel} in Blockbench (${exe})`, "ok");
      setStatus(`Opened ${baseName(m.rel)} in Blockbench`);
    } catch (e) {
      showToast(errText(e), "error");
    }
  };

  const copyModelJson = async (m: { rel: string; src: "pack" | "vanilla" }) => {
    if (!packDir) return;
    try {
      const text = current === m.rel ? content : (await api.readModelSource(packDir, m.rel)).text;
      const ok = await copyText(text);
      showToast(ok ? "Model JSON copied to the clipboard" : "Could not copy the JSON", ok ? "ok" : "error");
    } catch (e) {
      showToast(errText(e), "error");
    }
  };

  const handleNamed = async (newRel: string) => {
    const wasRename = nameModal?.mode === "rename";
    const oldRel = nameModal?.rel ?? "";
    setNameModal(null);
    if (!packDir) return;
    await loadModels(packDir);
    await handleSelect(newRel);
    refreshSummary();
    addLog(wasRename ? `Renamed ${oldRel} → ${newRel}` : `Duplicated ${oldRel} → ${newRel}`, "ok");
    showToast(wasRename ? `Renamed to ${baseName(newRel)}` : `Created ${baseName(newRel)}`, "ok");
  };

  const modelMenu = (m: { rel: string; src: "pack" | "vanilla" }): MenuItem[] => {
    const inPack = m.src === "pack";
    return [
      { label: "Open in editor", icon: "pencil", onClick: () => void handleSelect(m.rel) },
      {
        label: "Open in new window",
        icon: "external",
        disabled: !packDir,
        onClick: () => { if (packDir) void api.openEditorWindow("model", packDir, m.rel).catch((e) => showToast(errText(e), "error")); },
      },
      {
        label: "Open in external editor",
        icon: "external",
        disabled: !inPack || !packDir,
        onClick: () => { if (packDir) void api.openFile(modelPackPath(packDir, m.rel)).catch((err) => showToast(errText(err), "error")); },
      },
      { label: "Export copy…", icon: "download", disabled: !inPack, onClick: () => void handleModelExport(m) },
      {
        label: "Export model + textures…",
        icon: "archive",
        disabled: !inPack,
        onClick: () => void handleExportBundle(m),
      },
      {
        label: bbPath ? "Open in Blockbench" : "Open in Blockbench (not installed)",
        icon: "cube",
        disabled: !inPack || !bbPath,
        onClick: () => void openInBlockbench(m),
      },
      {
        label: "Copy JSON",
        icon: "file",
        onClick: () => void copyModelJson(m),
      },
      { label: "Duplicate…", icon: "plus", disabled: !inPack, onClick: () => setNameModal({ mode: "duplicate", rel: m.rel }) },
      { label: "Rename…", icon: "pencil", disabled: !inPack, onClick: () => setNameModal({ mode: "rename", rel: m.rel }) },
      { sep: true },
      {
        label: "Reveal in Explorer",
        icon: "folder",
        disabled: !inPack || !packDir,
        onClick: () => { if (packDir) void api.openPath(modelPackPath(packDir, m.rel), true).catch(() => undefined); },
      },
      {
        label: "Copy path",
        icon: "file",
        onClick: () =>
          void copyText(packDir ? modelPackPath(packDir, m.rel) : m.rel).then((ok) =>
            showToast(ok ? "Path copied" : "Could not copy the path", ok ? "ok" : "error"),
          ),
      },
      { sep: true },
      { label: "Delete…", icon: "trash", danger: true, disabled: !inPack || busy, onClick: () => void handleModelDelete(m) },
    ];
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
          const fresh = await api.readText(modelPackPath(packDir, current));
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
          <div className="res-chips cat-chips cat-chips-list">
            {MODEL_CATS.map((c) => {
              const n = c.id === "all" ? models.length : (catCounts.get(c.id) ?? 0);
              return (
                <button
                  key={c.id}
                  className={`res-chip ${cat === c.id ? "active" : ""} ${n === 0 ? "cat-zero" : ""}`}
                  onClick={() => setCat(c.id)}
                  title={`${n} model(s)`}
                >
                  {c.label} <span className="cat-count">{n}</span>
                </button>
              );
            })}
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
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => setModelModal({ mode: "gallery" })}
              title="Create a model from a template gallery"
            >
              <Icon name="layout" size={13} /> Gallery
            </button>
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => void pickJsonFile("Choose a model JSON to import").then((src) => { if (src) setModelModal({ mode: "import", source: src }); })}
              title="Import an existing model JSON into the pack"
            >
              <Icon name="download" size={13} /> Import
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
                  className={`model-item ${current === m.rel ? "active" : ""} ${picked.has(`${m.src}:${m.rel}`) ? "picked" : ""}`}
                  onClick={(ev) => {
                    if (ev.ctrlKey || ev.metaKey) {
                      togglePick(m);
                      return;
                    }
                    void handleSelect(m.rel);
                  }}
                  onContextMenu={(ev) => openMenu(ev, modelMenu(m))}
                  title={
                    m.src === "vanilla"
                      ? `${m.rel} (vanilla — saving writes a copy into your pack)`
                      : `${m.rel} · Ctrl-click to select for ZIP export`
                  }
                >
                  <Icon name="braces" size={13} />
                  <span className="ellipsis">{m.rel}</span>
                  {m.src === "vanilla" && <span className="model-src muted small">vanilla</span>}
                </button>
              ))
            )}
          </div>
          {picked.size > 0 && (
            <div className="multi-bar">
              <span className="badge badge-ok">{picked.size} selected</span>
              <button className="btn btn-ghost btn-sm" onClick={() => setPicked(new Set())}>
                Clear
              </button>
              <button className="btn btn-primary btn-sm" onClick={() => void exportPickedZip()} title="Save the selected pack models as a ZIP">
                <Icon name="download" size={13} /> Export ZIP…
              </button>
            </div>
          )}
          <div className="models-count muted small">
            {filtered.length} of {models.length} model(s){packModelCount ? ` · ${packModelCount} in pack` : ""}
            {packModelCount > 0 ? " · Ctrl-click to select for export" : ""}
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
      <ContextMenuView menu={menu} onClose={closeMenu} />
      {modelModal && packDir && (
        <NewModelModal packDir={packDir} initial={modelModal} onClose={() => setModelModal(null)} onCreated={(rel) => void handleModelCreated(rel)} />
      )}
      {nameModal && packDir && (
        <ModelNameModal packDir={packDir} state={nameModal} onClose={() => setNameModal(null)} onDone={(rel) => void handleNamed(rel)} />
      )}

    </div>
  );
}
